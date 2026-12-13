const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { backupGames } = require('../electron/services/backup.cjs');
const { restoreBackups, readBackupDetail } = require('../electron/services/restore.cjs');

async function exists(target) {
  try { await fs.stat(target); return true; } catch { return false; }
}

async function readJson(target) {
  return JSON.parse(await fs.readFile(target, 'utf8'));
}

function missingDrive() {
  for (const letter of ['Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z']) {
    if (!fsSync.existsSync(`${letter}:\\`)) return `${letter}:`;
  }
  return 'Z:';
}

test('restoreBackups puts games, saves, emulators, ROMs and clips back', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const install = path.join(base, 'Games', 'Test Game');
  await fs.mkdir(path.join(install, 'bin'), { recursive: true });
  await fs.writeFile(path.join(install, 'bin', 'game.exe'), 'game-bytes');
  const saves = path.join(base, 'Saves', 'Test Game');
  await fs.mkdir(saves, { recursive: true });
  await fs.writeFile(path.join(saves, 'slot1.sav'), 'save-bytes');

  const program = path.join(base, 'Dolphin');
  await fs.mkdir(path.join(program, 'Cache'), { recursive: true });
  await fs.writeFile(path.join(program, 'dolphin.exe'), 'exe');
  await fs.writeFile(path.join(program, 'Cache', 'shader.bin'), 'cache');
  const emuData = path.join(base, 'Dolphin Data');
  await fs.mkdir(path.join(emuData, 'GC'), { recursive: true });
  await fs.writeFile(path.join(emuData, 'GC', 'memory.raw'), 'save');

  const romFolder = path.join(base, 'ROMs', 'Game Boy Advance');
  await fs.mkdir(romFolder, { recursive: true });
  const romPath = path.join(romFolder, 'Zelda - The Minish Cap (USA).gba');
  const romSave = path.join(romFolder, 'Zelda - The Minish Cap (USA).sav');
  await fs.writeFile(romPath, 'rom-bytes');
  await fs.writeFile(romSave, 'rom-save');

  const clipFolder = path.join(base, 'Clips', 'Boss Fight');
  await fs.mkdir(clipFolder, { recursive: true });
  await fs.writeFile(path.join(clipFolder, 'Fight.mp4'), 'video-bytes');
  await fs.writeFile(path.join(clipFolder, 'Fight_mic.m4a'), 'mic-bytes');

  const destination = path.join(base, 'Destination');
  const backup = await backupGames({
    destination,
    games: [{
      provider: 'GOG', name: 'Test Game', id: 'test-game', installPath: install, installFolder: 'Test Game',
      launcherFile: '', steamAppsDir: '', size: 10,
      saves: [{ folder: saves, source: 'Save folder', selected: true }],
    }],
    emulators: [{
      name: 'Dolphin', systems: 'GameCube / Wii', exe: path.join(program, 'dolphin.exe'), programDir: program, size: 0,
      comps: [
        { label: 'Program folder (portable settings, firmware, saves)', folder: program, exclude: ['Cache'], selected: true, size: 0 },
        { label: 'Settings, saves, firmware & keys', folder: emuData, exclude: [], selected: true, size: 0 },
      ],
    }],
    roms: [{
      path: romPath, fileName: path.basename(romPath), title: 'Zelda - The Minish Cap', artTitle: 'Zelda - The Minish Cap (USA)',
      franchise: 'Zelda', system: { id: 'gba', name: 'Game Boy Advance', libretro: 'Nintendo - Game Boy Advance' },
      size: 9, totalSize: 13, parts: [], saves: [romSave],
    }],
    clips: [{ name: 'Boss Fight', folder: clipFolder, videos: 1, images: 0, size: 28 }],
    machine: 'TEST-PC',
  });
  assert.deepEqual(backup.problems, []);

  const vault = path.join(destination, 'Husk');
  const gameRoot = path.join(vault, 'PC Games', 'GOG', 'Test Game');
  const emuRoot = path.join(vault, 'Emulators', 'Dolphin');
  const romRoot = path.join(vault, 'ROMs', 'Game Boy Advance');
  const clipRoot = path.join(vault, 'Clips', 'Boss Fight');

  const detail = await readBackupDetail(gameRoot);
  assert.equal(detail.kind, 'pcgame');
  assert.equal(detail.hasGame, true);
  assert.equal(detail.saves.length, 1);
  assert.equal(detail.saves[0].program, false);
  assert.equal(detail.installFolder, 'Test Game');

  // Wipe the originals so a successful restore has to recreate them.
  await fs.rm(install, { recursive: true, force: true });
  await fs.rm(saves, { recursive: true, force: true });

  const restoreDir = path.join(base, 'Restored');
  const result = await restoreBackups({
    directories: [gameRoot, emuRoot, romRoot, clipRoot],
    custom: true,
    customDir: restoreDir,
    includePrimary: true,
    includeData: true,
    safety: false,
    documents: path.join(base, 'Documents'),
    currentSteam: '',
  });

  assert.equal(result.ok, 4, JSON.stringify(result));
  assert.deepEqual(result.problems, []);
  assert.equal(result.cancelled, false);

  assert.ok(await exists(path.join(restoreDir, 'Test Game', 'bin', 'game.exe')));
  assert.ok(await exists(path.join(saves, 'slot1.sav')));
  assert.ok(await exists(path.join(restoreDir, 'Dolphin', 'dolphin.exe')));
  assert.equal(await exists(path.join(restoreDir, 'Dolphin', 'Cache')), false);
  assert.ok(await exists(path.join(emuData, 'GC', 'memory.raw')));
  assert.ok(await exists(path.join(restoreDir, 'Game Boy Advance', 'Zelda', 'Zelda - The Minish Cap (USA).gba')));
  assert.ok(await exists(path.join(romFolder, 'Zelda - The Minish Cap (USA).sav')));
  assert.ok(await exists(path.join(clipFolder, 'Fight.mp4')));
  assert.ok(await exists(path.join(clipFolder, 'Fight_mic.m4a')));
  assert.ok(result.notes.includes('emu'));
});

test('restoreBackups rebuilds a Steam library layout and launcher manifest', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-steam-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const install = path.join(base, 'Steam', 'steamapps', 'common', 'Steam Game');
  await fs.mkdir(path.join(install, 'data'), { recursive: true });
  await fs.writeFile(path.join(install, 'data', 'pak0.pak'), 'pak');
  const manifestFile = path.join(base, 'appmanifest_440.acf');
  await fs.writeFile(manifestFile, '"AppState" { "installdir" "Steam Game" }');

  const destination = path.join(base, 'Destination');
  const backup = await backupGames({
    destination,
    games: [{
      provider: 'Steam', name: 'Steam Game', id: '440', installPath: install, installFolder: 'Steam Game',
      launcherFile: manifestFile, steamAppsDir: path.join(base, 'Steam', 'steamapps'), size: 100,
      saves: [],
    }],
  });
  assert.deepEqual(backup.problems, []);

  const gameRoot = path.join(destination, 'Husk', 'PC Games', 'Steam', 'Steam Game');
  const detail = await readBackupDetail(gameRoot);
  assert.equal(detail.steamAppsDir, path.join(base, 'Steam', 'steamapps'));

  const library = path.join(base, 'New Library');
  const result = await restoreBackups({
    directories: [gameRoot],
    custom: true,
    customDir: library,
    includePrimary: true,
    includeData: false,
    safety: false,
    documents: path.join(base, 'Documents'),
    currentSteam: '',
  });

  assert.equal(result.ok, 1, JSON.stringify(result));
  const steamApps = path.join(library, 'steamapps');
  assert.ok(await exists(path.join(steamApps, 'common', 'Steam Game', 'data', 'pak0.pak')));
  assert.ok(await exists(path.join(steamApps, 'appmanifest_440.acf')));
  assert.ok(result.notes.includes('steam'));
  assert.ok(result.notes.includes(`steamlib:${steamApps}`));
});

test('restoreBackups copies replaced save data into the safety folder', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-safety-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const saves = path.join(base, 'Saves', 'Safety Game');
  await fs.mkdir(saves, { recursive: true });
  await fs.writeFile(path.join(saves, 'slot1.sav'), 'old-save');

  const destination = path.join(base, 'Destination');
  await backupGames({
    destination,
    games: [{
      provider: 'Other', name: 'Safety Game', id: 'safety', installPath: path.join(base, 'Game'), installFolder: 'Safety Game',
      launcherFile: '', steamAppsDir: '', size: 0,
      saves: [{ folder: saves, source: 'Save folder', selected: true }],
    }],
    includeGame: false,
    includeSaves: true,
  });

  // Change the current data after the backup was made.
  await fs.writeFile(path.join(saves, 'changed-after-backup.txt'), 'newer');
  await fs.rm(path.join(saves, 'slot1.sav'));

  const gameRoot = path.join(destination, 'Husk', 'PC Games', 'Other', 'Safety Game');
  const safetyRoot = path.join(base, 'Safety');
  const result = await restoreBackups({
    directories: [gameRoot],
    custom: false,
    customDir: '',
    includePrimary: false,
    includeData: true,
    safety: true,
    safetyRoot,
    documents: path.join(base, 'Documents'),
    currentSteam: '',
  });

  assert.equal(result.ok, 1, JSON.stringify(result));
  assert.equal(result.safetyRoot, safetyRoot);
  assert.ok(await exists(path.join(saves, 'slot1.sav')));
  assert.ok(await exists(path.join(safetyRoot, 'Safety Game', '1', 'changed-after-backup.txt')));
});

test('restoreBackups falls back to Documents\\Husk ROMs when the original drive is gone', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-rom-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const root = path.join(base, 'Backup', 'ROMs', 'Game Boy');
  await fs.mkdir(path.join(root, 'Mario'), { recursive: true });
  await fs.writeFile(path.join(root, 'Mario', 'Mario Land.gb'), 'rom');
  const drive = missingDrive();
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify({
    tool: 'Husk', version: 2, kind: 'roms', name: 'Game Boy', provider: 'ROMs', complete: true,
    files: [{ file: 'Mario\\Mario Land.gb', original: `${drive}\\Old ROMs\\Mario Land.gb`, title: 'Mario Land', franchise: 'Mario', system: 'Game Boy', size: 3, isSave: false }],
  }, null, 2));

  const documents = path.join(base, 'Documents');
  const result = await restoreBackups({
    directories: [root],
    custom: false,
    customDir: '',
    includePrimary: true,
    includeData: false,
    safety: false,
    documents,
    currentSteam: '',
  });

  assert.equal(result.ok, 1, JSON.stringify(result));
  assert.ok(await exists(path.join(documents, 'Husk ROMs', 'Game Boy', 'Mario', 'Mario Land.gb')));
});

test('restoreBackups remaps Steam save folders to the current Steam root', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-steam-saves-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const oldSteam = path.join(base, 'Old Steam');
  const currentSteam = path.join(base, 'Current Steam');
  await fs.mkdir(currentSteam, { recursive: true });
  const savedFolder = path.join(oldSteam, 'userdata', '123', '440', 'remote');
  const root = path.join(base, 'Backup');
  await fs.mkdir(path.join(root, 'saves', '1'), { recursive: true });
  await fs.writeFile(path.join(root, 'saves', '1', 'save.dat'), 'steam-save');
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify({
    tool: 'Husk', version: 2, kind: 'pcgame', name: 'Steam Saves', provider: 'Steam', complete: true,
    steamRoot: oldSteam,
    saves: [{ dir: 'saves\\1', stored: savedFolder, size: 9, label: 'Steam userdata' }],
  }, null, 2));

  const result = await restoreBackups({
    directories: [root],
    custom: false,
    customDir: '',
    includePrimary: false,
    includeData: true,
    safety: false,
    documents: path.join(base, 'Documents'),
    currentSteam,
  });

  assert.equal(result.ok, 1, JSON.stringify(result));
  assert.ok(await exists(path.join(currentSteam, 'userdata', '123', '440', 'remote', 'save.dat')));
  assert.equal(await exists(path.join(savedFolder, 'save.dat')), false);
});

test('restoreBackups rewrites the Epic install location case-insensitively', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-epic-'));
  const previousProgramData = process.env.ProgramData;
  process.env.ProgramData = path.join(base, 'ProgramData');
  t.after(async () => {
    if (previousProgramData === undefined) delete process.env.ProgramData;
    else process.env.ProgramData = previousProgramData;
    await fs.rm(base, { recursive: true, force: true });
  });

  const oldInstall = path.join(base, 'Epic Games', 'Epic Game');
  const newInstall = path.join(base, 'New Library', 'Epic Game');
  const root = path.join(base, 'Backup');
  await fs.mkdir(path.join(root, 'game'), { recursive: true });
  await fs.writeFile(path.join(root, 'game', 'epic.exe'), 'epic-bytes');
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify({
    tool: 'Husk', version: 2, kind: 'pcgame', name: 'Epic Game', provider: 'Epic', complete: true,
    hasGame: true, gameSize: 10, installPath: oldInstall, installFolder: 'Epic Game', launcherFile: 'EpicGame.item',
    saves: [],
  }, null, 2));
  await fs.mkdir(path.join(root, 'launcher'), { recursive: true });
  const manifest = JSON.stringify({ InstallLocation: oldInstall.toUpperCase() });
  await fs.writeFile(path.join(root, 'launcher', 'EpicGame.item'), manifest);

  const result = await restoreBackups({
    directories: [root],
    custom: true,
    customDir: path.join(base, 'New Library'),
    includePrimary: true,
    includeData: false,
    safety: false,
    documents: path.join(base, 'Documents'),
    currentSteam: '',
  });

  assert.equal(result.ok, 1, JSON.stringify(result));
  assert.ok(await exists(path.join(newInstall, 'epic.exe')));
  assert.ok(result.notes.includes('epic'));

  const written = JSON.parse(await fs.readFile(
    path.join(base, 'ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', 'EpicGame.item'),
    'utf8',
  ));
  assert.equal(written.InstallLocation, newInstall);
});

test('readBackupDetail accepts manifests saved with a UTF-8 BOM', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-bom-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const root = path.join(base, 'Backup');
  await fs.mkdir(root, { recursive: true });
  const manifest = JSON.stringify({ tool: 'Husk', version: 2, kind: 'clips', name: 'BOM Clips', provider: 'Clips', saves: [] });
  await fs.writeFile(path.join(root, 'manifest.json'), `\uFEFF${manifest}`, 'utf8');

  const detail = await readBackupDetail(root);
  assert.equal(detail.name, 'BOM Clips');
  assert.equal(detail.kind, 'clips');
});

test('restoreBackups rejects manifest paths that escape the backup folder', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-unsafe-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const root = path.join(base, 'Backup', 'PC Games', 'Other', 'Unsafe');
  await fs.mkdir(root, { recursive: true });
  const outside = path.join(base, 'outside');
  await fs.mkdir(outside, { recursive: true });
  await fs.writeFile(path.join(outside, 'secret.sav'), 'outside');
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify({
    tool: 'Husk', version: 2, kind: 'pcgame', name: 'Unsafe', provider: 'Other', complete: true,
    saves: [{ dir: '..\\..\\..\\outside', stored: path.join(base, 'Target'), size: 7, label: 'Escape' }],
  }, null, 2));

  const result = await restoreBackups({
    directories: [root],
    custom: false,
    customDir: '',
    includePrimary: false,
    includeData: true,
    safety: false,
    documents: path.join(base, 'Documents'),
    currentSteam: '',
  });

  assert.equal(result.ok, 0);
  assert.deepEqual(result.problems, ['Unsafe']);
  assert.equal(await exists(path.join(base, 'Target', 'secret.sav')), false);
});
