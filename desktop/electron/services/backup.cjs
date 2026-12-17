const fs = require('node:fs/promises');
const path = require('node:path');
const { buildIntegrityIndex } = require('./integrity.cjs');
const { loadClipFiles } = require('./clips.cjs');
const {
  defaultRetention,
  createVersionId,
  waitForStagePath,
  promoteStage,
  discardStage,
  pruneItemVersions,
  readManifest: readVersionManifest,
} = require('./retention.cjs');

const emptyRoots = [
  'PC Games', 'Emulators', 'ROMs', 'Clips',
];

const readMe = [
  'HUSK BACKUP',
  '================',
  '',
  'This folder was made by Husk. Everything in here is plain files - you can browse it with Explorer.',
  '',
  '  PC Games\\<Launcher>\\<Game>\\   game\\ = the installed game, saves\\ = save data, launcher\\ = launcher manifest',
  '',
  'Each game folder has _about.txt (what it is), manifest.json (used by Restore), and a compressed per-file size inventory for Verify.',
  "To get everything back: open Husk > Restore. The emulators come back with their settings, so no re-setup is needed.",
  '',
].join('\r\n');

function safeName(value) {
  const clean = String(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '')
    .trim();
  return clean || 'Item';
}

function vaultRoot(destination) {
  const trimmed = String(destination || '').trim().replace(/[\\/]+$/, '');
  if (!trimmed) return '';
  if (/^[a-zA-Z]:$/.test(trimmed)) return `${trimmed}\\`;
  const leaf = path.basename(trimmed).toLowerCase();
  if (leaf === 'husk' || leaf === 'gamevault') return trimmed;
  return path.join(trimmed, 'Husk');
}

function normalizePath(value) {
  return path.resolve(String(value || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function isUnder(child, parent) {
  const normalizedChild = path.resolve(child).toLowerCase();
  const normalizedParent = path.resolve(parent).toLowerCase().replace(/[\\/]+$/, '');
  return normalizedChild.startsWith(`${normalizedParent}${path.sep}`);
}

function tokenizePath(fullPath, environment = {}) {
  const profile = environment.profile || process.env.USERPROFILE || '';
  const programData = environment.programData || process.env.ProgramData || '';
  if (profile && (normalizePath(fullPath) === normalizePath(profile) || isUnder(fullPath, profile))) {
    return `%USERPROFILE%${path.resolve(fullPath).slice(path.resolve(profile).replace(/[\\/]+$/, '').length)}`;
  }
  if (programData && (normalizePath(fullPath) === normalizePath(programData) || isUnder(fullPath, programData))) {
    return `%PROGRAMDATA%${path.resolve(fullPath).slice(path.resolve(programData).replace(/[\\/]+$/, '').length)}`;
  }
  return fullPath;
}

async function measureTree(directory) {
  let bytes = 0;
  let files = 0;
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try { entries = await fs.readdir(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.name.toLowerCase().endsWith('.gvpart')) continue;
      let stat;
      try { stat = await fs.lstat(full); } catch { continue; }
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) stack.push(full);
      else if (stat.isFile()) { bytes += stat.size; files++; }
    }
  }
  return { bytes, files };
}

async function copyTree(source, destination, context, exclude) {
  await fs.mkdir(destination, { recursive: true });
  const excluded = exclude ? new Set(exclude.map((name) => String(name).toLowerCase())) : null;
  const stack = [{ source, destination }];
  while (stack.length) {
    if (context.isCancelled()) throw new CancelledError();
    if (context.checkpoint) await context.checkpoint();
    const current = stack.pop();
    const entries = await fs.readdir(current.source, { withFileTypes: true });
    for (const entry of entries) {
      if (context.isCancelled()) throw new CancelledError();
      if (context.checkpoint) await context.checkpoint();
      if (entry.name.toLowerCase().endsWith('.gvpart')) { context.skipped++; continue; }
      if (excluded && excluded.has(entry.name.toLowerCase())) { context.skipped++; continue; }
      const from = path.join(current.source, entry.name);
      const to = path.join(current.destination, entry.name);
      let stat;
      try { stat = await fs.lstat(from); } catch { context.skipped++; continue; }
      if (stat.isSymbolicLink()) { context.skipped++; continue; }
      if (stat.isDirectory()) {
        await fs.mkdir(to, { recursive: true });
        stack.push({ source: from, destination: to });
      } else if (stat.isFile()) {
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.copyFile(from, to);
        try { await fs.utimes(to, stat.atime, stat.mtime); } catch { }
        context.copiedBytes += stat.size;
        context.copiedFiles++;
        context.report();
      }
    }
  }
}

async function copyFileInto(context, source, destination) {
  if (context.isCancelled()) throw new CancelledError();
  if (context.checkpoint) await context.checkpoint();
  let stat;
  try { stat = await fs.lstat(source); } catch { return false; }
  if (!stat.isFile() || stat.isSymbolicLink()) return false;
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.copyFile(source, destination);
  try { await fs.utimes(destination, stat.atime, stat.mtime); } catch { }
  context.copiedBytes += stat.size;
  context.copiedFiles++;
  context.report();
  return true;
}

class CancelledError extends Error {
  constructor() {
    super('Backup cancelled.');
    this.name = 'CancelledError';
  }
}

async function withVersionedItem(itemRoot, options, context, writeContent) {
  const root = path.resolve(itemRoot);
  await fs.mkdir(root, { recursive: true });
  const versionId = createVersionId();
  const stage = await waitForStagePath(root, versionId);
  let result;
  try {
    result = await writeContent(stage);
  } catch (error) {
    await discardStage(root, stage);
    throw error;
  }
  if (!result || result.cancelled || context.isCancelled()) {
    await discardStage(root, stage);
    return { ...(result || {}), good: false, cancelled: true, root, versionId: '' };
  }
  const stagedManifest = await readVersionManifest(stage);
  if (!stagedManifest) {
    await discardStage(root, stage);
    return { ...result, good: false, cancelled: false, root, versionId: '' };
  }
  const promoted = await promoteStage(root, stage, versionId);
  const good = result.good !== false;
  let pruned = { removed: [], errors: [] };
  if (good) {
    try {
      pruned = await pruneItemVersions(root, options.retention || defaultRetention());
    } catch (error) {
      context.log(`  Could not apply retention: ${error.message}`);
    }
    if (pruned.removed.length) context.log(`  Removed older unpinned version(s): ${pruned.removed.join(', ')}`);
    for (const failure of pruned.errors || []) context.log(`  Could not remove old version ${failure.id}: ${failure.error}`);
  }
  return {
    ...result,
    good,
    cancelled: false,
    root,
    versionId: promoted.manifest.versionId,
    pruned: pruned.removed || [],
  };
}

async function readManifest(root) {
  try {
    let text = await fs.readFile(path.join(root, 'manifest.json'), 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const manifest = JSON.parse(text);
    return manifest && typeof manifest === 'object' ? manifest : {};
  } catch { return {}; }
}

async function writeText(file, text) {
  await fs.writeFile(file, text, 'utf8');
}

function nowStamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function writeManifest(root, manifest, context) {
  manifest.tool = 'Husk';
  manifest.version = 2;
  manifest.integrityVersion = 1;
  manifest.integrityFile = '_integrity.jsonl.gz';
  context.setStatus(`Indexing files for verification: ${manifest.name || ''}`);
  const deep = context.deepIntegrity === true;
  const index = await buildIntegrityIndex(root, { deep });
  manifest.integrityFileCount = index.count;
  manifest.integrityBytes = index.bytes;
  manifest.integrityPartialFiles = index.partial;
  manifest.integrityComplete = index.written && index.complete;
  if (deep) manifest.integrityDeep = true;
  await writeText(path.join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

async function resolveGameRoot(vault, game) {
  let root = path.join(vault, 'PC Games', safeName(game.provider), safeName(game.name));
  let manifest = await readManifest(root);
  if (game.id && manifest.id && String(manifest.id) !== String(game.id)) {
    root = `${root} (${safeName(game.id)})`;
  }
  return root;
}

async function backupGame(vault, game, options, context) {
  const root = await resolveGameRoot(vault, game);
  return withVersionedItem(root, options, context, async (stage) => {
    const manifest = {};
    let good = true;
    let cancelled = false;

    if (options.includeGame) {
      if (!(await directoryExists(game.installPath))) {
        context.log(`Install folder missing: ${game.installPath}`);
        good = false;
      } else {
        context.log('  Copying game files...');
        const copiedBefore = context.copiedBytes;
        try {
          await copyTree(game.installPath, path.join(stage, 'game'), context);
          manifest.hasGame = true;
          manifest.gameSize = Math.max(0, context.copiedBytes - copiedBefore);
        } catch (error) {
          if (error instanceof CancelledError) cancelled = true;
          else context.log(`  ERROR: ${error.message}`);
          good = false;
        }
      }
      if (game.launcherFile && await fileExists(game.launcherFile)) {
        const launcherDir = path.join(stage, 'launcher');
        await fs.mkdir(launcherDir, { recursive: true });
        await fs.copyFile(game.launcherFile, path.join(launcherDir, path.basename(game.launcherFile)));
        manifest.launcherFile = path.basename(game.launcherFile);
      }
      if (manifest.gameSize === undefined) manifest.gameSize = Math.max(0, Number(game.size) || 0);
    }

    if (options.includeSaves && !cancelled) {
      const saves = [];
      let index = 0;
      for (const save of game.saves || []) {
        if (context.isCancelled()) { cancelled = true; good = false; break; }
        if (save.selected === false) continue;
        if (options.selectedSaves && !options.selectedSaves.has(`${game.installPath}|${save.folder}`)) continue;
        if (!(await directoryExists(save.folder))) continue;
        index++;
        const relative = `saves\\${index}`;
        context.log(`  Copying saves: ${save.folder}`);
        const copiedBefore = context.copiedBytes;
        try {
          await copyTree(save.folder, path.join(stage, 'saves', String(index)), context);
          saves.push({ stored: tokenizePath(save.folder), dir: relative, size: Math.max(0, context.copiedBytes - copiedBefore), label: save.source });
        } catch (error) {
          if (error instanceof CancelledError) cancelled = true;
          else context.log(`  ERROR: ${error.message}`);
          good = false;
        }
      }
      manifest.saves = saves;
    }

    manifest.id = game.id || '';
    manifest.installPath = game.installPath || '';
    manifest.installFolder = game.installFolder || '';
    manifest.steamAppsDir = game.steamAppsDir || '';
    manifest.kind = 'pcgame';
    manifest.provider = game.provider || '';
    manifest.name = game.name || '';
    manifest.date = nowStamp();
    manifest.machine = context.machine;
    manifest.complete = good;
    await writeManifest(stage, manifest, context);
    await writeText(path.join(stage, '_about.txt'), [
      `${game.name} (${game.provider})`,
      `Backed up ${nowStamp()} from ${context.machine}`,
      '',
      `game\\      installed game files (originally ${game.installPath})`,
      'saves\\     save data folders (numbered; manifest.json says where each one goes)',
      'launcher\\  launcher manifest so the launcher recognises the restored game',
      '',
    ].join('\r\n'));
    context.log(good ? '  OK' : '  Finished with problems');
    return { good, cancelled };
  });
}

async function backupEmulator(vault, emulator, duplicate, options, context) {
  const name = `${safeName(emulator.name)}${duplicate > 1 ? ` (${duplicate})` : ''}`;
  const root = path.join(vault, 'Emulators', name);
  return withVersionedItem(root, options, context, async (stage) => {
    const manifest = {};
    const saves = [];
    let good = true;
    let index = 0;
    const about = [`${emulator.name} (${emulator.systems})`, `Backed up ${nowStamp()}`, ''];

    for (const comp of emulator.comps || []) {
      if (comp.selected === false) continue;
      if (!(comp.folder && await directoryExists(comp.folder))) continue;
      if (context.isCancelled()) return { good: false, cancelled: true };
      const isProgram = String(comp.label || '').startsWith('Program');
      const sub = isProgram ? 'program' : `data${++index}`;
      context.log(`  Copying ${isProgram ? 'program folder' : 'settings/saves'}: ${comp.folder}`);
      try {
        await copyTree(comp.folder, path.join(stage, sub), context, comp.exclude || []);
        saves.push({ stored: tokenizePath(comp.folder), dir: sub, size: comp.size < 0 ? 0 : (Number(comp.size) || 0), label: comp.label });
        about.push(`${sub}\\   ${comp.label}  (from ${comp.folder})`);
      } catch (error) {
        if (error instanceof CancelledError) return { good: false, cancelled: true };
        context.log(`  ERROR: ${error.message}`);
        good = false;
      }
    }

    manifest.saves = saves;
    manifest.installPath = emulator.programDir || '';
    manifest.launcherFile = emulator.exe ? path.basename(emulator.exe) : '';
    manifest.kind = 'emulator';
    manifest.provider = 'Emulators';
    manifest.name = emulator.name || '';
    manifest.date = nowStamp();
    manifest.machine = context.machine;
    manifest.complete = good;
    await writeManifest(stage, manifest, context);
    await writeText(path.join(stage, '_about.txt'), `${about.join('\r\n')}\r\n`);
    context.log(good ? '  OK' : '  Finished with problems');
    return { good, cancelled: false };
  });
}

async function backupRoms(vault, roms, options, context) {
  const bySystem = new Map();
  for (const rom of roms) {
    const system = rom.system && rom.system.name ? rom.system.name : 'Other';
    if (!bySystem.has(system)) bySystem.set(system, []);
    bySystem.get(system).push(rom);
  }

  let allGood = true;
  for (const [system, items] of bySystem) {
    if (context.isCancelled()) return { good: false, cancelled: true };
    const root = path.join(vault, 'ROMs', safeName(system));
    const itemResult = await withVersionedItem(root, options, context, async (stage) => {
      const manifest = {};
      const files = new Map();
      let good = true;
      context.log(`  ${system}: ${items.length} game(s)`);
      for (const rom of items) {
        if (context.isCancelled()) return { good: false, cancelled: true };
        const franchise = safeName(rom.franchise || 'Other');
        const sub = rom.parts && rom.parts.length ? path.join(franchise, safeName(rom.title)) : franchise;
        const sources = [{ file: rom.path, isSave: false }];
        for (const part of rom.parts || []) sources.push({ file: part, isSave: false });
        for (const save of rom.saves || []) sources.push({ file: save, isSave: true });
        for (const source of sources) {
          if (!(await fileExists(source.file))) continue;
          const relative = path.join(sub, path.basename(source.file));
          try {
            if (!(await copyFileInto(context, source.file, path.join(stage, relative)))) continue;
            const stat = await fs.stat(source.file);
            files.set(relative.toLowerCase(), {
              file: relative,
              original: tokenizePath(source.file),
              title: rom.title,
              franchise: rom.franchise,
              system,
              size: stat.size,
              isSave: source.isSave,
            });
          } catch (error) {
            if (error instanceof CancelledError) return { good: false, cancelled: true };
            context.log(`  ERROR: ${error.message}`);
            good = false;
          }
        }
      }
      manifest.files = Array.from(files.values());
      manifest.kind = 'roms';
      manifest.provider = 'ROMs';
      manifest.name = system;
      manifest.date = nowStamp();
      manifest.machine = context.machine;
      manifest.complete = good;
      await writeManifest(stage, manifest, context);

      const lines = manifest.files
        .filter((record) => !record.isSave)
        .map((record) => `${record.franchise || ''}  |  ${record.title || ''}  |  ${record.file || ''}  |  ${record.size || 0}`)
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
      await writeText(path.join(stage, '_catalog.txt'), `${system} - catalogue\r\nBacked up ${nowStamp()}\r\n\r\n${lines.join('\r\n')}\r\n`);
      await writeText(path.join(stage, '_about.txt'), [
        `${system} games, sorted by series (Mario, Zelda, Pokemon...). Save files / save states that sat next to the games are included.`,
        '_catalog.txt lists everything. manifest.json remembers where each file came from.',
        '',
      ].join('\r\n'));
      return { good, cancelled: false };
    });
    if (itemResult.cancelled) return { good: false, cancelled: true };
    if (!itemResult.good) allGood = false;
  }
  context.log(allGood ? '  OK' : '  Finished with problems');
  return { good: allGood, cancelled: false };
}

async function backupClip(vault, group, options, context) {
  const root = path.join(vault, 'Clips', safeName(group.name));
  return withVersionedItem(root, options, context, async (stage) => {
    const filesDir = path.join(stage, 'files');
    await fs.mkdir(filesDir, { recursive: true });
    const base = path.resolve(String(group.folder || '').replace(/[\\/]+$/, ''));
    const files = await loadClipFiles(group.folder);
    const copied = new Set();
    let size = 0;
    let copiedCount = 0;
    let good = true;

    for (const file of files) {
      for (const source of [file.path, ...(file.audioTracks || [])]) {
        if (context.isCancelled()) return { good: false, cancelled: true };
        const key = path.resolve(source).toLowerCase();
        if (copied.has(key)) continue;
        copied.add(key);
        const resolved = path.resolve(source);
        const relative = resolved.toLowerCase().startsWith(`${base.toLowerCase()}${path.sep}`) ? resolved.slice(base.length).replace(/^[\\/]+/, '') : path.basename(source);
        try {
          if (await copyFileInto(context, source, path.join(filesDir, relative))) {
            size += (await fs.stat(source)).size;
            copiedCount++;
          } else good = false;
        } catch (error) {
          if (error instanceof CancelledError) return { good: false, cancelled: true };
          context.log(`  ERROR: ${error.message}`);
          good = false;
        }
      }
    }

    const manifest = {};
    manifest.saves = [{ stored: tokenizePath(group.folder), dir: 'files', size, label: 'Clips and screenshots' }];
    manifest.kind = 'clips';
    manifest.provider = 'Clips';
    manifest.name = group.name;
    manifest.date = nowStamp();
    manifest.machine = context.machine;
    manifest.complete = good;
    await writeManifest(stage, manifest, context);
    await writeText(path.join(stage, '_about.txt'), [
      `Instant replays / clips and screenshots for ${group.name} (${copiedCount} files, including separate audio tracks).`,
      'Original folder is recorded in manifest.json.',
      '',
    ].join('\r\n'));
    context.log(good ? '  OK' : '  Finished with problems');
    return { good, cancelled: false };
  });
}

async function directoryExists(directory) {
  try { return (await fs.stat(directory)).isDirectory(); } catch { return false; }
}async function fileExists(file) {
  try { return (await fs.stat(file)).isFile(); } catch { return false; }
}

async function backupGames(options) {
  const destination = String(options.destination || '').trim();
  if (!destination) throw new Error('Choose a backup destination first.');
  const vault = vaultRoot(destination);
  await fs.mkdir(vault, { recursive: true });
  for (const root of emptyRoots) await fs.mkdir(path.join(vault, root), { recursive: true });
  await writeText(path.join(vault, '_READ ME FIRST.txt'), readMe);

  const games = Array.isArray(options.games) ? options.games : [];
  const emulators = Array.isArray(options.emulators) ? options.emulators : [];
  const roms = Array.isArray(options.roms) ? options.roms : [];
  const clips = Array.isArray(options.clips) ? options.clips : [];
  const onProgress = options.onProgress || (() => { });
  const onLog = options.onLog || (() => { });
  const isCancelled = options.isCancelled || (() => false);
  const includeGame = options.includeGame !== false;
  const includeSaves = options.includeSaves !== false;
  const retention = options.retention || defaultRetention();

  let totalBytes = 0;
  for (const game of games) {
    if (includeGame && game.installPath) totalBytes += (await measureTree(game.installPath)).bytes;
    if (includeSaves) for (const save of game.saves || []) {
      if (save.selected === false) continue;
      if (options.selectedSaves && !options.selectedSaves.has(`${game.installPath}|${save.folder}`)) continue;
      totalBytes += (await measureTree(save.folder)).bytes;
    }
  }
  for (const emulator of emulators) {
    for (const comp of emulator.comps || []) {
      if (comp.selected === false) continue;
      totalBytes += (await measureTree(comp.folder)).bytes;
    }
  }
  for (const rom of roms) totalBytes += Math.max(0, Number(rom.totalSize) || Number(rom.size) || 0);
  for (const clip of clips) totalBytes += Math.max(0, Number(clip.size) || 0);

  let lastReport = 0;
  const context = {
    machine: options.machine || process.env.COMPUTERNAME || 'Windows PC',
    deepIntegrity: options.deepVerify === true || options.deepIntegrity === true,
    copiedBytes: 0,
    copiedFiles: 0,
    skipped: 0,
    isCancelled,
    checkpoint: options.checkpoint || null,
    report() {
      const now = Date.now();
      if (now - lastReport < 250 && context.copiedBytes !== totalBytes) return;
      lastReport = now;
      onProgress({ copiedBytes: context.copiedBytes, copiedFiles: context.copiedFiles, totalBytes, skipped: context.skipped });
    },
    log(message) { onLog(String(message)); },
    setStatus(status) { onProgress({ status, copiedBytes: context.copiedBytes, copiedFiles: context.copiedFiles, totalBytes, skipped: context.skipped }); },
  };

  const items = [];
  for (const game of games) {
    items.push({
      name: game.name,
      label: `${game.provider}: ${game.name}`,
      run: () => backupGame(vault, game, { includeGame, includeSaves, selectedSaves: options.selectedSaves, retention }, context),
    });
  }

  const emulatorSeen = new Map();
  for (const emulator of emulators) {
    const base = safeName(emulator.name);
    const occurrence = (emulatorSeen.get(base) || 0) + 1;
    emulatorSeen.set(base, occurrence);
    items.push({
      name: emulator.name,
      label: `Emulators: ${emulator.name}`,
      run: () => backupEmulator(vault, emulator, occurrence, { retention }, context),
    });
  }
  // One manifest per console, so group ROMs into a single item per system.
  const romSystems = new Map();
  for (const rom of roms) {
    const system = rom.system && rom.system.name ? rom.system.name : 'Other';
    if (!romSystems.has(system)) romSystems.set(system, []);
    romSystems.get(system).push(rom);
  }
  for (const [system, list] of romSystems) {
    items.push({ name: system, label: `ROMs: ${system} (${list.length})`, run: () => backupRoms(vault, list, { retention }, context) });
  }
  for (const clip of clips) {
    items.push({ name: clip.name, label: `Clips: ${clip.name}`, run: () => backupClip(vault, clip, { retention }, context) });
  }

  let ok = 0;
  const problems = [];
  let cancelled = false;
  for (const [index, item] of items.entries()) {
    if (isCancelled()) { cancelled = true; break; }
    if (cancelled) break;
    context.setStatus(`[${index + 1}/${items.length}] ${item.name}`);
    context.log(`[${index + 1}/${items.length}] ${item.label}`);
    try {
      const result = await item.run();
      const good = typeof result === 'boolean' ? result : result.good;
      if (result && result.cancelled) { cancelled = true; break; }
      if (good) ok++; else problems.push(item.name);
    } catch (error) {
      if (error instanceof CancelledError) { cancelled = true; break; }
      context.log(`  ERROR: ${error.message}`);
      problems.push(item.name);
    }
    if (context.isCancelled()) cancelled = true;
    if (cancelled) break;
  }

  onProgress({ copiedBytes: context.copiedBytes, copiedFiles: context.copiedFiles, totalBytes, skipped: context.skipped, status: cancelled ? 'Cancelled' : 'Finished' });
  return { vault, ok, problems, cancelled, copiedBytes: context.copiedBytes, copiedFiles: context.copiedFiles, skipped: context.skipped };
}

module.exports = { backupGames, vaultRoot, safeName, tokenizePath, copyTree, measureTree, CancelledError };
