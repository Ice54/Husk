const fs = require('node:fs/promises');
const path = require('node:path');

const HISTORY_DIR = '.husk-history';
const WORK_DIR = '.husk-work';
const DEFAULT_KEEP = 3;
const MAX_KEEP = 100;

function defaultRetention() {
  return { mode: 'count', keep: DEFAULT_KEEP };
}

function sanitizeRetention(value, previous) {
  const prev = previous && typeof previous === 'object' ? previous : defaultRetention();
  const source = value && typeof value === 'object' ? value : {};
  const mode = source.mode === 'all' || source.mode === 'count'
    ? source.mode
    : (prev.mode === 'all' ? 'all' : 'count');
  const rawKeep = Number.isFinite(Number(source.keep)) ? Number(source.keep) : (Number(prev.keep) || DEFAULT_KEEP);
  const keep = Math.min(MAX_KEEP, Math.max(1, Math.round(rawKeep) || DEFAULT_KEEP));
  return { mode, keep };
}

function createVersionId(date = new Date()) {
  const pad = (value, length = 2) => String(value).padStart(length, '0');
  const random = Math.random().toString(36).slice(2, 6);
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}-${random}`;
}

async function readManifest(root) {
  try {
    let text = await fs.readFile(path.join(root, 'manifest.json'), 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const manifest = JSON.parse(text);
    if (!manifest || typeof manifest !== 'object') return null;
    if (manifest.tool !== 'Husk' && manifest.tool !== 'GameVault') return null;
    return manifest;
  } catch { return null; }
}

async function writeManifest(root, manifest) {
  await fs.writeFile(path.join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function manifestSize(manifest) {
  const files = Array.isArray(manifest.files) ? manifest.files : [];
  const saves = Array.isArray(manifest.saves) ? manifest.saves : [];
  return (manifest.hasGame ? Number(manifest.gameSize || 0) : 0)
    + saves.reduce((sum, item) => sum + Number(item && item.size || 0), 0)
    + files.reduce((sum, item) => sum + Number(item && item.size || 0), 0);
}

function describeVersion(root, manifest, latest) {
  const id = latest
    ? String(manifest.versionId || 'latest')
    : String(manifest.versionId || path.basename(root));
  return {
    id,
    directory: path.resolve(root),
    date: String(manifest.versionDate || manifest.date || ''),
    backupDate: String(manifest.date || ''),
    size: manifestSize(manifest),
    complete: manifest.complete !== false,
    pinned: manifest.pinned === true,
    latest: latest === true,
    legacy: !manifest.versionId,
    kind: String(manifest.kind || 'pcgame'),
    name: String(manifest.name || path.basename(root)),
    provider: String(manifest.provider || ''),
  };
}

async function listItemVersions(itemRoot) {
  const root = path.resolve(itemRoot);
  const versions = [];
  const latestManifest = await readManifest(root);
  if (latestManifest) versions.push(describeVersion(root, latestManifest, true));

  let entries = [];
  try { entries = await fs.readdir(path.join(root, HISTORY_DIR), { withFileTypes: true }); } catch { entries = []; }
  const history = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(root, HISTORY_DIR, entry.name);
    const manifest = await readManifest(directory);
    if (!manifest) continue;
    history.push(describeVersion(directory, manifest, false));
  }
  history.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id.localeCompare(a.id));
  versions.push(...history);
  return versions;
}

async function uniqueHistoryDir(itemRoot, versionId) {
  const base = path.join(itemRoot, HISTORY_DIR, versionId);
  let candidate = base;
  let suffix = 2;
  while (true) {
    try { await fs.access(candidate); candidate = `${base}-${suffix++}`; }
    catch { return candidate; }
  }
}

async function archiveLatest(itemRoot) {
  const root = path.resolve(itemRoot);
  const latestManifest = await readManifest(root);
  if (!latestManifest) return null;
  let versionId = String(latestManifest.versionId || '');
  if (!versionId) versionId = `legacy-${createVersionId()}`;
  const historyDir = await uniqueHistoryDir(root, versionId);
  await fs.mkdir(historyDir, { recursive: true });
  const entries = await fs.readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === HISTORY_DIR || entry.name === WORK_DIR) continue;
    await fs.rename(path.join(root, entry.name), path.join(historyDir, entry.name));
  }
  latestManifest.versionId = path.basename(historyDir);
  latestManifest.pinned = latestManifest.pinned === true;
  latestManifest.archivedAt = new Date().toISOString();
  await writeManifest(historyDir, latestManifest);
  return { directory: historyDir, manifest: latestManifest };
}

async function cleanupWork(root) {
  try { await fs.rm(path.join(root, WORK_DIR), { recursive: true, force: true }); } catch { /* best effort */ }
}

async function waitForStagePath(itemRoot, versionId) {
  const root = path.resolve(itemRoot);
  const work = path.join(root, WORK_DIR);
  const stage = path.join(work, versionId);
  await fs.mkdir(stage, { recursive: true });
  return stage;
}

async function promoteStage(itemRoot, stage, versionId) {
  const root = path.resolve(itemRoot);
  const manifest = await readManifest(stage);
  if (!manifest) throw new Error('The backup staging folder has no manifest.');
  const date = new Date();
  manifest.versionId = versionId;
  manifest.versionDate = date.toISOString();
  manifest.pinned = manifest.pinned === true;
  await writeManifest(stage, manifest);

  const archived = await archiveLatest(root);
  const entries = await fs.readdir(stage, { withFileTypes: true });
  for (const entry of entries) {
    await fs.rename(path.join(stage, entry.name), path.join(root, entry.name));
  }
  await cleanupWork(root);
  return { manifest, archived };
}

async function discardStage(itemRoot, stage) {
  if (stage) { try { await fs.rm(stage, { recursive: true, force: true }); } catch { /* ignore */ } }
  await cleanupWork(itemRoot);
}

async function setVersionPinned(directory, pinned) {
  const root = path.resolve(directory);
  if (!root.trim()) throw new Error('Invalid backup version path.');
  const manifest = await readManifest(root);
  if (!manifest) throw new Error('This folder does not contain a valid Husk/GameVault manifest.');
  manifest.pinned = pinned === true;
  await writeManifest(root, manifest);
  return {
    directory: root,
    pinned: manifest.pinned,
    versionId: String(manifest.versionId || (path.basename(path.dirname(root)) === HISTORY_DIR ? path.basename(root) : 'latest')),
  };
}

function isHistoryVersion(itemRoot, versionDirectory) {
  const root = path.resolve(itemRoot);
  const target = path.resolve(versionDirectory);
  const historyRoot = path.join(root, HISTORY_DIR);
  const relative = path.relative(historyRoot, target);
  if (!relative || path.isAbsolute(relative) || relative.startsWith('..') || relative.includes(path.sep)) return false;
  return true;
}

async function deleteVersion(itemRoot, versionDirectory) {
  if (!isHistoryVersion(itemRoot, versionDirectory)) {
    throw new Error('Only older saved versions can be deleted. The current version is kept.');
  }
  await fs.rm(path.resolve(versionDirectory), { recursive: true, force: true });
  return true;
}

async function pruneItemVersions(itemRoot, retentionInput) {
  const retention = sanitizeRetention(retentionInput);
  if (retention.mode === 'all') return { removed: [], kept: (await listItemVersions(itemRoot)).length, errors: [] };
  const versions = await listItemVersions(itemRoot);
  const remove = [];
  const kept = [];
  for (const [index, version] of versions.entries()) {
    if (version.latest || index < retention.keep || version.pinned) kept.push(version.id);
    else remove.push(version);
  }
  const removed = [];
  const errors = [];
  for (const version of remove) {
    try {
      await fs.rm(version.directory, { recursive: true, force: true });
      removed.push(version.id);
    } catch (error) {
      errors.push({ id: version.id, error: error && error.message ? error.message : String(error) });
    }
  }
  return { removed, kept: versions.length - removed.length, errors };
}

module.exports = {
  HISTORY_DIR,
  WORK_DIR,
  DEFAULT_KEEP,
  MAX_KEEP,
  defaultRetention,
  sanitizeRetention,
  createVersionId,
  waitForStagePath,
  promoteStage,
  discardStage,
  listItemVersions,
  setVersionPinned,
  deleteVersion,
  isHistoryVersion,
  pruneItemVersions,
  readManifest,
  writeManifest,
  manifestSize,
};
