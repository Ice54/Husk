const fs = require('node:fs/promises');
const path = require('node:path');
const { safeName, copyTree, CancelledError } = require('./backup.cjs');

// Port of RunRestore / RestoreGame / RestoreSaves / RestoreEmulator / RestoreRoms in
// backend/Jobs.cs. The backup layout and manifest fields are the same, so C# and
// legacy GameVault backups restore here too.

const kindNames = { pcgame: 'PC games', emulator: 'Emulators', roms: 'ROMs', clips: 'Clips' };

function normalize(value) {
  return path.resolve(String(value || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function isUnder(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

function isSameOrUnder(child, parent) {
  return normalize(child) === normalize(parent) || isUnder(child, parent);
}

// Manifest paths must stay inside the backup folder.
function safeRelative(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)) return null;
  const full = path.resolve(root, relative);
  return isUnder(full, root) ? full : null;
}

// U.ExpandEnvironmentVariables / Environment.ExpandEnvironmentVariables equivalent.
function expandStored(value) {
  return String(value || '').replace(/%([^%]+)%/g, (all, name) => {
    const key = String(name);
    const found = process.env[key] !== undefined ? process.env[key]
      : process.env[key.toUpperCase()] !== undefined ? process.env[key.toUpperCase()]
        : process.env[key.toLowerCase()];
    return found === undefined ? all : found;
  });
}

async function pathExists(target) {
  try { return await fs.stat(target); } catch { return null; }
}

async function isDirectory(target) {
  const stat = await pathExists(target);
  return !!stat && stat.isDirectory();
}

async function isFile(target) {
  const stat = await pathExists(target);
  return !!stat && stat.isFile();
}

async function driveAvailable(target) {
  const root = path.parse(path.resolve(target)).root;
  if (!root) return false;
  return isDirectory(root);
}

async function hasAnyFile(directory) {
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try { entries = await fs.readdir(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.isFile()) return true;
      if (entry.isDirectory()) stack.push(path.join(current, entry.name));
    }
  }
  return false;
}

async function readBackupDetail(directory) {
  if (typeof directory !== 'string' || !directory.trim()) throw new Error('Invalid backup path.');
  const root = path.resolve(directory.trim());
  let manifest;
  try {
    let text = await fs.readFile(path.join(root, 'manifest.json'), 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    manifest = JSON.parse(text);
  } catch { throw new Error('This folder does not contain a valid Husk/GameVault manifest.'); }
  if (!manifest || (manifest.tool !== 'Husk' && manifest.tool !== 'GameVault')) {
    throw new Error('This folder does not contain a valid Husk/GameVault manifest.');
  }
  const kind = manifest.kind || 'pcgame';
  const saves = (Array.isArray(manifest.saves) ? manifest.saves : [])
    .filter((save) => save && typeof save === 'object' && typeof save.dir === 'string')
    .map((save) => ({
      dir: String(save.dir),
      stored: typeof save.stored === 'string' ? save.stored : '',
      size: Number(save.size) || 0,
      label: String(save.label || ''),
      program: String(save.dir).toLowerCase() === 'program',
    }));
  const files = (Array.isArray(manifest.files) ? manifest.files : [])
    .filter((file) => file && typeof file === 'object' && typeof file.file === 'string')
    .map((file) => ({
      file: String(file.file),
      original: typeof file.original === 'string' ? file.original : '',
      title: String(file.title || ''),
      franchise: String(file.franchise || ''),
      system: String(file.system || ''),
      size: Number(file.size) || 0,
      isSave: file.isSave === true,
    }));
  const size = (manifest.hasGame ? Number(manifest.gameSize || 0) : 0)
    + saves.reduce((sum, item) => sum + item.size, 0)
    + files.reduce((sum, item) => sum + item.size, 0);
  return {
    directory: root,
    name: String(manifest.name || path.basename(root)),
    kind,
    kindName: kindNames[kind] || kind,
    provider: String(manifest.provider || ''),
    date: String(manifest.date || ''),
    complete: manifest.complete !== false,
    size,
    hasGame: manifest.hasGame === true,
    gameSize: Number(manifest.gameSize) || 0,
    installPath: String(manifest.installPath || ''),
    installFolder: String(manifest.installFolder || ''),
    steamAppsDir: String(manifest.steamAppsDir || ''),
    steamRoot: String(manifest.steamRoot || ''),
    launcherFile: String(manifest.launcherFile || ''),
    saves,
    files,
  };
}

class RestoreContext {
  constructor(options, totalBytes) {
    this.copiedBytes = 0;
    this.copiedFiles = 0;
    this.skipped = 0;
    this.totalBytes = totalBytes;
    this.isCancelled = options.isCancelled || (() => false);
    this.checkpoint = options.checkpoint || null;
    this.onProgress = options.onProgress || (() => { });
    this.onLog = options.onLog || (() => { });
    this.lastReport = 0;
  }

  report(force) {
    const now = Date.now();
    if (!force && now - this.lastReport < 250) return;
    this.lastReport = now;
    this.onProgress({
      copiedBytes: this.copiedBytes,
      copiedFiles: this.copiedFiles,
      totalBytes: this.totalBytes,
      skipped: this.skipped,
    });
  }

  status(status) {
    this.onProgress({
      status,
      copiedBytes: this.copiedBytes,
      copiedFiles: this.copiedFiles,
      totalBytes: this.totalBytes,
      skipped: this.skipped,
    });
  }

  log(message) { this.onLog(String(message)); }

  check() {
    if (this.isCancelled()) throw new CancelledError();
  }
}

async function safetyCopy(context, source, safetyRoot, name, index) {
  const destination = path.join(safetyRoot, safeName(name), String(index));
  context.log(`  Saving a safety copy of current data -> ${destination}`);
  await copyTree(source, destination, {
    isCancelled: context.isCancelled,
    checkpoint: context.checkpoint,
    skipped: 0,
    copiedBytes: 0,
    copiedFiles: 0,
    report: () => { },
  });
  return destination;
}

function steamLibraryDir(customDir, provider) {
  const base = String(customDir).replace(/[\\/]+$/, '');
  if (path.basename(base).toLowerCase() === 'steamapps') return base;
  return path.join(base, 'steamapps');
}

async function restoreGame(detail, options, context, notes) {
  const root = detail.directory;
  const source = safeRelative(root, 'game');
  if (!source || !(await isDirectory(source))) {
    context.log('  This backup has no game files.');
    return false;
  }
  const folder = detail.installFolder || safeName(detail.name);
  let target;
  let steamApps = '';
  if (!options.custom) {
    target = expandStored(detail.installPath);
    if (!target) { context.log('  This backup does not record the original install folder.'); return false; }
    if (!(await driveAvailable(target))) {
      context.log(`  Original drive ${path.parse(target).root} is not connected. Connect it, or restore to "Another folder".`);
      return false;
    }
    steamApps = detail.steamAppsDir;
  } else if (detail.provider === 'Steam') {
    steamApps = steamLibraryDir(options.customDir, detail.provider);
    target = path.join(steamApps, 'common', folder);
    notes.add(`steamlib:${steamApps}`);
  } else {
    target = path.join(options.customDir, folder);
  }
  if (isSameOrUnder(target, root)) {
    context.log('  Refusing to restore a game into its own backup folder.');
    return false;
  }

  context.log(`  Restoring game files to ${target}`);
  try {
    await copyTree(source, target, context);
  } catch (error) {
    if (error instanceof CancelledError) throw error;
    context.log(`  ERROR: ${error.message}`);
    return false;
  }

  const launcher = detail.launcherFile ? safeRelative(root, path.join('launcher', detail.launcherFile)) : null;
  if (detail.provider === 'Steam') {
    if (launcher && await isFile(launcher) && steamApps) {
      await fs.mkdir(steamApps, { recursive: true });
      await fs.copyFile(launcher, path.join(steamApps, detail.launcherFile));
    }
    notes.add('steam');
  } else if (detail.provider === 'Epic') {
    if (launcher && await isFile(launcher)) await restoreEpicManifest(context, launcher, detail.installPath, target);
    notes.add('epic');
  } else {
    notes.add('other');
  }
  return true;
}

async function restoreEpicManifest(context, launcher, oldInstall, newInstall) {
  try {
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    const directory = path.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
    await fs.mkdir(directory, { recursive: true });
    let text = await fs.readFile(launcher, 'utf8');
    if (oldInstall && normalize(oldInstall) !== normalize(newInstall)) {
      const from = String(oldInstall).replace(/[\\/]+$/, '').replace(/\\/g, '\\\\');
      const to = String(newInstall).replace(/[\\/]+$/, '').replace(/\\/g, '\\\\');
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escaped, 'gi'), () => to);
    }
    await fs.writeFile(path.join(directory, path.basename(launcher)), text, 'utf8');
  } catch (error) {
    context.log(`  Could not write the Epic manifest (${error.message}). Close the Epic launcher and try again.`);
  }
}

async function restoreSaves(detail, options, context, safety, safetyRoot, currentSteam) {
  let good = true;
  let index = 0;
  for (const save of detail.saves) {
    context.check();
    index++;
    const source = safeRelative(detail.directory, save.dir);
    if (!source || !(await isDirectory(source))) {
      context.log(`  Data missing from backup: ${save.dir}`);
      good = false;
      continue;
    }
    let destination = expandStored(save.stored);
    if (!destination) { context.log('  Backup save entry has no original location.'); good = false; continue; }
    if (detail.steamRoot && currentSteam && isSameOrUnder(destination, detail.steamRoot)) {
      const relative = path.relative(path.resolve(detail.steamRoot), path.resolve(destination));
      destination = path.join(currentSteam, relative);
    }
    if (!(await driveAvailable(destination))) {
      context.log(`  Drive for ${destination} is not available.`);
      good = false;
      continue;
    }
    if (isSameOrUnder(destination, detail.directory)) {
      context.log('  Refusing to restore save data into the backup folder itself.');
      good = false;
      continue;
    }
    if (safety && safetyRoot && await isDirectory(destination) && await hasAnyFile(destination)) {
      try {
        await safetyCopy(context, destination, safetyRoot, detail.name, index);
      } catch (error) {
        if (error instanceof CancelledError) throw error;
        context.log(`  Could not make a safety copy: ${error.message}`);
      }
    }
    context.log(`  Restoring to ${destination}`);
    try {
      await copyTree(source, destination, context);
    } catch (error) {
      if (error instanceof CancelledError) throw error;
      context.log(`  ERROR: ${error.message}`);
      good = false;
    }
  }
  return good;
}

async function restoreEmulator(detail, options, context) {
  let good = true;
  let index = 0;
  for (const save of detail.saves) {
    context.check();
    index++;
    if (save.program && !options.includePrimary) continue;
    if (!save.program && !options.includeData) continue;
    const source = safeRelative(detail.directory, save.dir);
    if (!source || !(await isDirectory(source))) {
      context.log(`  Missing from backup: ${save.dir}`);
      good = false;
      continue;
    }
    let destination = expandStored(save.stored);
    if (!destination) { context.log('  Backup entry has no original location.'); good = false; continue; }
    // The program folder can go somewhere new; settings must go back where the
    // emulator looks for them.
    if (save.program && options.custom) destination = path.join(options.customDir, safeName(detail.name));
    if (!(await driveAvailable(destination))) {
      context.log(`  Drive for ${destination} is not available.`);
      good = false;
      continue;
    }
    if (!save.program && options.safety && options.safetyRoot && await isDirectory(destination) && await hasAnyFile(destination)) {
      try {
        await safetyCopy(context, destination, options.safetyRoot, detail.name, index);
      } catch (error) {
        if (error instanceof CancelledError) throw error;
        context.log(`  Could not make a safety copy: ${error.message}`);
      }
    }
    context.log(`  Restoring ${save.program ? 'program' : 'settings/saves'} to ${destination}`);
    try {
      await copyTree(source, destination, context);
    } catch (error) {
      if (error instanceof CancelledError) throw error;
      context.log(`  ERROR: ${error.message}`);
      good = false;
    }
  }
  return good;
}

async function restoreRoms(detail, options, context) {
  let good = true;
  const documents = options.documents || path.join(process.env.USERPROFILE || '', 'Documents');
  for (const record of detail.files) {
    context.check();
    if (record.isSave ? !options.includeData : !options.includePrimary) continue;
    const source = safeRelative(detail.directory, record.file);
    if (!source || !(await isFile(source))) {
      context.log(`  Missing from backup: ${record.file}`);
      good = false;
      continue;
    }
    let destination;
    if (options.custom) {
      destination = path.join(options.customDir, safeName(record.system || detail.name), record.file);
    } else {
      destination = expandStored(record.original);
      if (!destination || !(await driveAvailable(destination))) {
        // Original drive is gone - use a tidy folder next to the user's documents.
        destination = path.join(documents, 'Husk ROMs', safeName(record.system || detail.name), record.file);
      }
    }
    if (!destination || isSameOrUnder(destination, detail.directory)) {
      context.log(`  Refusing to restore ${record.file} into the backup folder.`);
      good = false;
      continue;
    }
    try {
      if (context.checkpoint) await context.checkpoint();
      await fs.mkdir(path.dirname(destination), { recursive: true });
      const stat = await fs.stat(source);
      await fs.copyFile(source, destination);
      try { await fs.utimes(destination, stat.atime, stat.mtime); } catch { }
      context.copiedBytes += stat.size;
      context.copiedFiles++;
      context.report();
    } catch (error) {
      if (error instanceof CancelledError) throw error;
      context.log(`  ERROR: ${error.message}`);
      good = false;
    }
  }
  context.log(good ? '  OK' : '  Finished with problems');
  return good;
}

function selectedBytes(detail, options) {
  let total = 0;
  if (detail.kind === 'emulator') {
    for (const save of detail.saves) {
      if ((save.program && options.includePrimary) || (!save.program && options.includeData)) total += save.size;
    }
  } else if (detail.kind === 'roms') {
    for (const file of detail.files) {
      if ((file.isSave && options.includeData) || (!file.isSave && options.includePrimary)) total += file.size;
    }
  } else if (detail.kind === 'clips') {
    for (const save of detail.saves) total += save.size;
  } else {
    if (detail.kind === 'pcgame' && options.includePrimary && detail.hasGame) total += detail.gameSize;
    if (options.includeData) for (const save of detail.saves) total += save.size;
  }
  return total;
}

async function restoreBackups(options) {
  const directories = Array.isArray(options.directories) ? options.directories : [];
  if (directories.length === 0) throw new Error('Select at least one backup to restore.');
  if (options.custom) {
    const customDir = String(options.customDir || '').trim();
    if (!customDir) throw new Error('Pick the folder to restore into, or choose "Put everything back where it was".');
    if (!path.isAbsolute(customDir)) throw new Error('The restore folder must be an absolute path.');
  }
  const normalized = {
    custom: options.custom === true,
    customDir: String(options.customDir || '').trim(),
    includePrimary: options.includePrimary !== false,
    includeData: options.includeData !== false,
    safety: options.safety === true,
    safetyRoot: String(options.safetyRoot || '').trim(),
    documents: String(options.documents || '').trim(),
    currentSteam: String(options.currentSteam || '').trim(),
  };
  if (normalized.safety && !normalized.safetyRoot) {
    normalized.safetyRoot = path.join(process.env.USERPROFILE || '', 'Documents', 'Husk Restore Safety', timestamp());
  }

  if (normalized.custom) await fs.mkdir(normalized.customDir, { recursive: true });

  const details = [];
  let totalBytes = 0;
  for (const directory of directories) {
    const detail = await readBackupDetail(directory);
    details.push(detail);
    totalBytes += selectedBytes(detail, normalized);
  }

  const context = new RestoreContext(options, totalBytes);
  const notes = new Set();
  let ok = 0;
  const problems = [];
  let cancelled = false;
  for (const [index, detail] of details.entries()) {
    if (context.isCancelled()) { cancelled = true; break; }
    context.status(`[${index + 1}/${details.length}] ${detail.name}`);
    context.log(`[${index + 1}/${details.length}] ${detail.provider}: ${detail.name}`);
    let good = true;
    try {
      if (detail.kind === 'emulator') {
        good = await restoreEmulator(detail, normalized, context);
        if (normalized.includeData) notes.add('emu');
      } else if (detail.kind === 'roms') {
        good = await restoreRoms(detail, normalized, context);
      } else if (detail.kind === 'clips') {
        good = await restoreSaves(detail, normalized, context, false, '', normalized.currentSteam);
      } else {
        if (normalized.includePrimary && detail.hasGame) {
          good = await restoreGame(detail, normalized, context, notes) && good;
        }
        if (normalized.includeData && detail.saves.length > 0) {
          good = await restoreSaves(detail, normalized, context, normalized.safety, normalized.safetyRoot, normalized.currentSteam) && good;
        }
      }
    } catch (error) {
      if (error instanceof CancelledError) { cancelled = true; break; }
      context.log(`  ERROR: ${error.message}`);
      good = false;
    }
    if (good) ok++; else problems.push(detail.name);
    if (context.isCancelled()) { cancelled = true; break; }
  }

  context.report(true);
  return {
    ok,
    problems,
    cancelled,
    notes: Array.from(notes),
    restoredBytes: context.copiedBytes,
    restoredFiles: context.copiedFiles,
    safetyRoot: normalized.safety ? normalized.safetyRoot : '',
  };
}

function timestamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

module.exports = { readBackupDetail, restoreBackups, expandStored, safeRelative };
