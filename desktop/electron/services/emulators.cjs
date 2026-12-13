const fs = require('node:fs/promises');
const path = require('node:path');
const { defaultPaths } = require('./paths.cjs');

// Port of the EmuScanner table in backend/Emulators.cs. Keep names and folder lists in sync.
function def(name, systems, exes, dataDirs, exclude) {
  return { name, systems, exes, dataDirs, exclude };
}

const definitions = [
  def('Dolphin', 'GameCube / Wii', ['dolphin.exe'], ['%APPDATA%\\Dolphin Emulator', '{DOCS}\\Dolphin Emulator', '%LOCALAPPDATA%\\Dolphin Emulator'], ['Cache', 'Logs']),
  def('PCSX2', 'PlayStation 2', ['pcsx2-qt.exe', 'pcsx2.exe', 'pcsx2x64.exe', 'pcsx2-qtx64.exe', 'pcsx2-qtx64-avx2.exe', 'pcsx2x64-avx2.exe'], ['{DOCS}\\PCSX2', '%APPDATA%\\PCSX2'], ['cache', 'logs', 'covers']),
  def('RPCS3', 'PlayStation 3', ['rpcs3.exe'], [], ['cache', 'log']),
  def('DuckStation', 'PlayStation', ['duckstation-qt-x64-releasefast.exe', 'duckstation-qt-x64-release.exe', 'duckstation-nogui-x64-releasefast.exe', 'duckstation-qt.exe'], ['{DOCS}\\DuckStation', '%APPDATA%\\DuckStation'], ['cache', 'covers']),
  def('PPSSPP', 'PSP', ['ppssppwindows64.exe', 'ppssppwindows.exe', 'ppssppsdl.exe'], ['{DOCS}\\PPSSPP', '%USERPROFILE%\\PPSSPP'], ['cache']),
  def('Cemu', 'Wii U', ['cemu.exe'], ['%LOCALAPPDATA%\\Cemu', '%APPDATA%\\Cemu'], ['shaderCache', 'cache']),
  def('Ryujinx', 'Nintendo Switch', ['ryujinx.exe', 'ryujinx.ava.exe'], ['%APPDATA%\\Ryujinx'], ['cache', 'logs', 'log']),
  def('Yuzu', 'Nintendo Switch', ['yuzu.exe'], ['%APPDATA%\\yuzu'], ['shader', 'cache', 'log']),
  def('Suyu', 'Nintendo Switch', ['suyu.exe'], ['%APPDATA%\\suyu'], ['shader', 'cache', 'log']),
  def('Eden', 'Nintendo Switch', ['eden.exe'], ['%APPDATA%\\eden'], ['shader', 'cache', 'log']),
  def('Citra', 'Nintendo 3DS', ['citra-qt.exe', 'citra.exe'], ['%APPDATA%\\Citra'], ['shaders', 'log']),
  def('Lime3DS', 'Nintendo 3DS', ['lime3ds-gui.exe', 'lime3ds.exe'], ['%APPDATA%\\Lime3DS'], ['shaders', 'log']),
  def('Azahar', 'Nintendo 3DS', ['azahar.exe'], ['%APPDATA%\\Azahar'], ['shaders', 'log']),
  def('melonDS', 'Nintendo DS', ['melonds.exe'], ['%APPDATA%\\melonDS'], ['cache', 'logs', 'log']),
  def('DeSmuME', 'Nintendo DS', ['desmume.exe'], [], ['cache', 'logs', 'log']),
  def('mGBA', 'Game Boy / Color / Advance', ['mgba-qt.exe', 'mgba.exe', 'mgba-sdl.exe'], ['%APPDATA%\\mGBA', '%LOCALAPPDATA%\\mGBA'], ['cache', 'logs', 'log']),
  def('VisualBoyAdvance-M', 'Game Boy / Advance', ['visualboyadvance-m.exe', 'vbam.exe'], ['%APPDATA%\\visualboyadvance-m'], ['cache', 'logs', 'log']),
  def('Project64', 'Nintendo 64', ['project64.exe'], [], ['cache', 'logs', 'log']),
  def('Snes9x', 'Super Nintendo', ['snes9x-x64.exe', 'snes9x.exe'], [], ['cache', 'logs', 'log']),
  def('Mesen', 'NES / SNES / Game Boy / PC Engine', ['mesen.exe', 'mesen2.exe'], ['{DOCS}\\Mesen2', '{DOCS}\\Mesen'], ['cache', 'logs', 'log']),
  def('FCEUX', 'NES', ['fceux.exe'], [], ['cache', 'logs', 'log']),
  def('Nestopia', 'NES', ['nestopia.exe'], ['%APPDATA%\\Nestopia'], ['cache', 'logs', 'log']),
  def('BizHawk', 'Multi-system', ['emuhawk.exe'], [], ['cache', 'logs', 'log']),
  def('RetroArch', 'Multi-system (cores)', ['retroarch.exe'], ['%APPDATA%\\RetroArch'], ['thumbnails', 'logs']),
  def('Mednafen', 'Multi-system', ['mednafen.exe'], [], ['cache', 'logs', 'log']),
  def('Ares', 'Multi-system', ['ares.exe'], ['{DOCS}\\ares', '%APPDATA%\\ares'], ['cache', 'logs', 'log']),
  def('Flycast', 'Dreamcast / Naomi', ['flycast.exe'], ['%APPDATA%\\flycast', '{DOCS}\\flycast'], ['cache', 'logs', 'log']),
  def('Redream', 'Dreamcast', ['redream.exe'], [], ['cache', 'logs', 'log']),
  def('Xemu', 'Original Xbox', ['xemu.exe'], ['%APPDATA%\\xemu'], ['cache', 'logs', 'log']),
  def('Xenia', 'Xbox 360', ['xenia.exe', 'xenia_canary.exe'], [], ['cache', 'logs', 'log']),
  def('Vita3K', 'PlayStation Vita', ['vita3k.exe'], ['%APPDATA%\\Vita3K'], ['cache', 'logs', 'log']),
  def('ScummVM', 'Classic adventure games', ['scummvm.exe'], ['%APPDATA%\\ScummVM'], ['cache', 'logs', 'log']),
  def('DOSBox', 'Old DOS games', ['dosbox.exe', 'dosbox-x.exe', 'dosbox-staging.exe'], ['%LOCALAPPDATA%\\DOSBox', '%LOCALAPPDATA%\\dosbox-staging', '%APPDATA%\\DOSBox'], ['cache', 'logs', 'log']),
];

const skipDirs = new Set([
  'windows', '$recycle.bin', 'system volume information', 'appdata', 'node_modules', '.git', 'steamapps', 'steamlibrary',
  'roms', 'rom', 'isos', 'saves', 'windowsapps', 'recovery', 'msocache', 'programdata', 'users',
]);

function normalize(value) {
  return path.resolve(value).replace(/[\\/]+$/, '').toLowerCase();
}

function isUnder(child, parent) {
  const normalizedChild = path.resolve(child).toLowerCase();
  const normalizedParent = path.resolve(parent).toLowerCase().replace(/[\\/]+$/, '');
  return normalizedChild.startsWith(`${normalizedParent}${path.sep}`);
}

async function directoryExists(directory) {
  try { return (await fs.stat(directory)).isDirectory(); } catch { return false; }
}

function expandDataDir(raw, paths) {
  return raw
    .replace(/\{DOCS\}/gi, paths.documents || '')
    .replace(/%APPDATA%/gi, paths.roaming || '')
    .replace(/%LOCALAPPDATA%/gi, paths.local || '')
    .replace(/%USERPROFILE%/gi, paths.profile || '')
    .replace(/%PROGRAMDATA%/gi, paths.programData || '');
}

async function walk(directory, depth, maxDepth, minDepth, byExe, hits) {
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return; }
  if (depth >= minDepth) {
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.exe')) continue;
      const match = byExe.get(entry.name.toLowerCase());
      if (match) hits.push({ def: match, exe: path.join(directory, entry.name) });
    }
  }
  if (depth >= maxDepth) return;
  for (const entry of entries) {
    if (!entry.isDirectory() || skipDirs.has(entry.name.toLowerCase())) continue;
    await walk(path.join(directory, entry.name), depth + 1, maxDepth, minDepth, byExe, hits);
  }
}

async function measureTree(directory, excludes = []) {
  const excluded = new Set(excludes.map((name) => String(name).toLowerCase()));
  let bytes = 0;
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try { entries = await fs.readdir(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (excluded.has(entry.name.toLowerCase())) continue;
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { stack.push(full); continue; }
      if (!entry.isFile()) continue;
      try { bytes += (await fs.stat(full)).size; } catch { }
    }
  }
  return bytes;
}

async function scanEmulators(options = {}) {
  const drives = (options.drives || []).filter(Boolean);
  const paths = { ...defaultPaths(), ...(options.paths || {}) };
  const customFolders = options.customFolders || [];
  const byExe = new Map();
  for (const item of definitions) for (const exe of item.exes) byExe.set(exe.toLowerCase(), item);

  const hits = [];
  for (const drive of drives) {
    await walk(drive, 0, 1, 1, byExe, hits);
    const sub = ['Emulators', 'Emulation', 'Emu', 'Games\\Emulators', 'Tools', 'Program Files', 'Program Files (x86)', 'Games', 'Software', 'Apps', 'Retro'];
    for (const folder of sub) {
      const target = path.join(drive, folder);
      if (await directoryExists(target)) await walk(target, 0, 3, 1, byExe, hits);
    }
  }
  const userDirs = [
    path.join(paths.local || '', 'Programs'),
    path.join(paths.profile || '', 'Downloads'),
    path.join(paths.profile || '', 'Desktop'),
    paths.documents || '',
  ];
  for (const folder of userDirs) if (folder && await directoryExists(folder)) await walk(folder, 0, 3, 0, byExe, hits);
  for (const folder of customFolders) if (folder && await directoryExists(folder)) await walk(folder, 0, 4, 0, byExe, hits);

  // One entry per (emulator, program folder).
  const list = [];
  const seenDirs = new Set();
  const dataGiven = new Set();
  for (const hit of hits) {
    const programDir = path.dirname(hit.exe);
    const key = `${hit.def.name}|${normalize(programDir)}`;
    if (seenDirs.has(key)) continue;
    seenDirs.add(key);
    list.push({
      name: hit.def.name,
      systems: hit.def.systems,
      exe: hit.exe,
      programDir,
      comps: [{
        label: 'Program folder (portable settings, firmware, saves)',
        folder: programDir,
        exclude: hit.def.exclude,
        selected: true,
        size: -1,
      }],
    });
  }

  // Settings / saves / firmware living in AppData or Documents.
  for (const item of definitions) {
    const dataDirs = [];
    for (const raw of item.dataDirs) {
      const folder = expandDataDir(raw, paths);
      if (!folder || dataDirs.includes(folder)) continue;
      if (await directoryExists(folder)) dataDirs.push(folder);
    }
    if (dataDirs.length === 0) continue;
    let target = list.find((entry) => entry.name === item.name);
    if (!target) {
      target = { name: item.name, systems: item.systems, exe: '', programDir: '', comps: [] };
      list.push(target);
    }
    if (dataGiven.has(item.name)) continue;
    dataGiven.add(item.name);
    for (const folder of dataDirs) {
      const covered = list.some((entry) => entry.name === item.name && entry.programDir && (normalize(entry.programDir) === normalize(folder) || isUnder(folder, entry.programDir)));
      if (covered) continue;
      target.comps.push({ label: 'Settings, saves, firmware & keys', folder, exclude: item.exclude, selected: true, size: -1 });
    }
  }

  const emulators = list.filter((entry) => entry.comps.length > 0);
  for (const entry of emulators) {
    let total = 0;
    for (const comp of entry.comps) {
      comp.size = await measureTree(comp.folder, comp.exclude);
      total += comp.size;
    }
    entry.size = total;
    entry.checked = false;
  }
  emulators.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return emulators;
}

module.exports = { scanEmulators, measureTree, definitions, normalize };
