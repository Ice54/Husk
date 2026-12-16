const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { createGunzip } = require('node:zlib');
const { listDrives } = require('./drives.cjs');
const { listItemVersions } = require('./retention.cjs');
const { hashFile } = require('./integrity.cjs');

const legacyNames = new Set(['windows', 'program files', 'program files (x86)', 'programdata', 'users', 'system volume information', '$recycle.bin']);
const kindNames = { pcgame: 'PC games', emulator: 'Emulators', roms: 'ROMs', clips: 'Clips' };

function isInside(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`));
}

async function readManifest(directory) {
  const filename = path.join(directory, 'manifest.json');
  try {
    let text = await fs.readFile(filename, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const manifest = JSON.parse(text);
    if (!manifest || (manifest.tool !== 'Husk' && manifest.tool !== 'GameVault')) return null;
    return manifest;
  } catch { return null; }
}

async function describeBackup(directory, manifest) {
  const files = Array.isArray(manifest.files) ? manifest.files : [];
  const saves = Array.isArray(manifest.saves) ? manifest.saves : [];
  const kind = manifest.kind || 'pcgame';
  const size = (manifest.hasGame ? Number(manifest.gameSize || 0) : 0)
    + saves.reduce((sum, item) => sum + Number(item.size || 0), 0)
    + files.reduce((sum, item) => sum + Number(item.size || 0), 0);
  let versions = [];
  try { versions = await listItemVersions(directory); } catch { versions = []; }
  return {
    id: path.resolve(directory),
    directory: path.resolve(directory),
    name: manifest.name || path.basename(directory),
    kind: kindNames[kind] || kind,
    kindKey: kind,
    provider: manifest.provider || '',
    date: manifest.date || '',
    size,
    complete: manifest.complete !== false,
    integrity: Number(manifest.integrityVersion || 0) > 0,
    contents: manifest.hasGame ? 'Game files' : files.length ? `${files.length} files` : '',
    folderCount: saves.length,
    pinned: manifest.pinned === true,
    versionCount: versions.length || 1,
    versions,
  };
}

async function findBackupDirs(directory, depth, results, seen) {
  const key = path.resolve(directory).toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  const manifest = await readManifest(directory);
  if (manifest) { results.push(await describeBackup(directory, manifest)); return; }
  if (depth <= 0) return;
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('$')) continue;
    await findBackupDirs(path.join(directory, entry.name), depth - 1, results, seen);
  }
}

async function findBackups(driveList = null) {
  const drives = driveList || await listDrives();
  const results = [];
  const seen = new Set();
  for (const drive of drives) {
    if (!drive.ready) continue;
    const root = drive.root;
    await findBackupDirs(path.join(root, 'Husk'), 5, results, seen);
    await findBackupDirs(path.join(root, 'GameVault'), 5, results, seen);
    let entries;
    try { entries = await fs.readdir(root, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory() || legacyNames.has(entry.name.toLowerCase())) continue;
      for (const tool of ['Husk', 'GameVault']) await findBackupDirs(path.join(root, entry.name, tool), 5, results, seen);
    }
  }
  results.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  return results;
}

function safeBackupPath(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative)) return null;
  const full = path.resolve(root, relative);
  return isInside(root, full) && full !== path.resolve(root) ? full : null;
}

async function verifyLegacy(root, manifest, report) {
  const issues = [];
  let checked = 0;
  const addIssue = (message) => { if (issues.length < 30) issues.push(message); };
  if (manifest.hasGame && !(await existsDirectory(path.join(root, 'game')))) addIssue('Game folder is missing.');
  for (const save of Array.isArray(manifest.saves) ? manifest.saves : []) {
    const folder = safeBackupPath(root, save.dir || '');
    if (!folder || !(await existsDirectory(folder))) addIssue(`Folder is missing or unsafe: ${save.dir || '(blank)'}`);
    else checked++;
  }
  for (const file of Array.isArray(manifest.files) ? manifest.files : []) {
    const target = safeBackupPath(root, file.file || '');
    if (!target) { addIssue(`Unsafe manifest path: ${file.file || '(blank)'}`); continue; }
    let stat;
    try { stat = await fs.stat(target); } catch { addIssue(`File is missing: ${file.file}`); continue; }
    if (!stat.isFile()) addIssue(`Not a file: ${file.file}`);
    else if (file.size && stat.size !== Number(file.size)) addIssue(`File size differs: ${file.file}`);
    else checked++;
  }
  report({ checked, issues: issues.length, legacy: true });
  return { hasIndex: false, complete: manifest.complete !== false, hasErrors: issues.length > 0 || manifest.complete === false, checked, issues, summary: `${checked} basic checks; legacy backup has no per-file inventory.` };
}

async function existsDirectory(directory) {
  try { return (await fs.stat(directory)).isDirectory(); } catch { return false; }
}

async function verifyBackup(directory, report = () => {}, options = {}) {
  const root = path.resolve(directory);
  const manifest = await readManifest(root);
  if (!manifest) throw new Error('This folder does not contain a valid Husk/GameVault manifest.');
  const indexName = manifest.integrityFile || '_integrity.jsonl.gz';
  const indexPath = safeBackupPath(root, indexName);
  if (!indexPath) throw new Error('The manifest contains an unsafe integrity index path.');
  const deep = options && options.deep === true;
  try { await fs.access(indexPath); } catch {
    if (Number(manifest.integrityVersion || 0) > 0) return { hasIndex: true, complete: false, hasErrors: true, checked: 0, missing: 1, mismatched: 0, issues: ['The manifest references a missing integrity inventory.'], summary: 'Integrity inventory is missing.' };
    return verifyLegacy(root, manifest, report);
  }

  const issues = [];
  const addIssue = (message) => { if (issues.length < 30) issues.push(message); };
  let checked = 0, missing = 0, mismatched = 0, unsafe = 0, bytes = 0;
  let hashed = 0, hashMismatched = 0, hashAvailable = 0;
  let footer = null;
  const stream = createReadStream(indexPath).pipe(createGunzip());
  const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line) continue;
      let record;
      try { record = JSON.parse(line); } catch { addIssue('Integrity inventory contains invalid JSON.'); continue; }
      if (record.type === 'end') { footer = record; continue; }
      if (record.type !== 'file') continue;
      const expected = Number(record.size);
      bytes += Number.isFinite(expected) && expected > 0 ? expected : 0;
      const target = safeBackupPath(root, record.path);
      if (!target) { unsafe++; addIssue(`Unsafe inventory path: ${record.path}`); continue; }
      let stat;
      try { stat = await fs.stat(target); } catch { missing++; addIssue(`File is missing: ${record.path}`); continue; }
      if (!stat.isFile()) { missing++; addIssue(`Not a file: ${record.path}`); }
      else if (stat.size !== expected) { mismatched++; addIssue(`File size differs: ${record.path}`); }
      else {
        let hashBad = false;
        if (deep && typeof record.sha256 === 'string' && record.sha256.length === 64) {
          hashAvailable++;
          try {
            const actual = await hashFile(target);
            hashed++;
            if (actual !== record.sha256) { hashBad = true; hashMismatched++; addIssue(`File content differs: ${record.path}`); }
          } catch { hashBad = true; mismatched++; addIssue(`Could not read file for content verification: ${record.path}`); }
        }
        if (!hashBad) checked++;
      }
      if ((checked + missing + mismatched + unsafe) % 250 === 0) report({ checked, missing, mismatched, bytes });
    }
  } catch (error) {
    addIssue(`Could not read integrity inventory: ${error.message}`);
  } finally { lines.close(); stream.destroy(); }

  const counted = checked + missing + mismatched;
  const indexComplete = !!footer && footer.version === 1 && footer.complete === true
    && Number(footer.count) === counted
    && Number(footer.count) === Number(manifest.integrityFileCount)
    && Number(footer.bytes) === Number(manifest.integrityBytes)
    && manifest.integrityComplete === true;
  if (!footer) addIssue('Integrity inventory footer is missing or truncated.');
  if (footer && Number(footer.partial || 0) > 0) addIssue(`${footer.partial} incomplete .gvpart file(s) were present while indexing.`);
  if (!manifest.complete) addIssue('Backup manifest is marked incomplete.');
  if (!indexComplete) addIssue('Integrity inventory is incomplete or inconsistent with the manifest.');
  report({ checked, missing, mismatched, unsafe, bytes, done: true });
  const deepNote = deep
    ? (hashAvailable > 0
      ? `; ${hashed} file hash(es) checked, ${hashMismatched} content mismatch(es)`
      : '; no SHA-256 hashes were stored in this backup (size checks only)')
    : '';
  return {
    hasIndex: true,
    complete: indexComplete && manifest.complete === true,
    hasErrors: missing + mismatched + hashMismatched + unsafe > 0 || manifest.complete !== true || !indexComplete,
    checked,
    missing,
    mismatched,
    unsafe,
    bytes,
    deep: deep,
    hashed,
    hashAvailable,
    hashMismatched,
    issues,
    summary: `${checked} files checked (${bytes} bytes); ${missing} missing, ${mismatched} size mismatches, ${unsafe} unsafe paths${deepNote}${indexComplete ? '' : '; inventory incomplete'}`,
  };
}

module.exports = { findBackups, verifyBackup, safeBackupPath };
