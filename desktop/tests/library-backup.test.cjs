const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { backupGames } = require('../electron/services/backup.cjs');
const { verifyBackup } = require('../electron/services/backup-service.cjs');

async function exists(target) {
  try { await fs.stat(target); return true; } catch { return false; }
}

test('backupGames writes emulators, ROMs, and clips in the legacy layout', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-library-backup-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));

  const program = path.join(base, 'Dolphin');
  await fs.mkdir(path.join(program, 'Cache'), { recursive: true });
  await fs.writeFile(path.join(program, 'dolphin.exe'), 'exe');
  await fs.writeFile(path.join(program, 'portable.ini'), 'config');
  await fs.writeFile(path.join(program, 'Cache', 'shader.bin'), 'cache');

  const data = path.join(base, 'Dolphin Data');
  await fs.mkdir(path.join(data, 'GC'), { recursive: true });
  await fs.writeFile(path.join(data, 'GC', 'memory.raw'), 'save');

  const romFolder = path.join(base, 'ROMs', 'Game Boy Advance');
  await fs.mkdir(romFolder, { recursive: true });
  const romPath = path.join(romFolder, 'Zelda - The Minish Cap (USA).gba');
  const savePath = path.join(romFolder, 'Zelda - The Minish Cap (USA).sav');
  await fs.writeFile(romPath, Buffer.alloc(9 * 1024));
  await fs.writeFile(savePath, 'save');

  const clipFolder = path.join(base, 'Clips', 'Boss Fight');
  await fs.mkdir(clipFolder, { recursive: true });
  await fs.writeFile(path.join(clipFolder, 'Fight.mp4'), 'video-bytes');
  await fs.writeFile(path.join(clipFolder, 'Fight_mic.m4a'), 'mic-bytes');

  const destination = path.join(base, 'Destination');
  const result = await backupGames({
    destination,
    games: [],
    emulators: [{
      name: 'Dolphin', systems: 'GameCube / Wii', exe: path.join(program, 'dolphin.exe'), programDir: program, size: 0,
      comps: [
        { label: 'Program folder (portable settings, firmware, saves)', folder: program, exclude: ['Cache'], selected: true, size: 0 },
        { label: 'Settings, saves, firmware & keys', folder: data, exclude: [], selected: true, size: 0 },
      ],
    }],
    roms: [{
      path: romPath, fileName: path.basename(romPath), title: 'Zelda - The Minish Cap', artTitle: 'Zelda - The Minish Cap (USA)',
      franchise: 'Zelda', system: { id: 'gba', name: 'Game Boy Advance', libretro: 'Nintendo - Game Boy Advance' },
      size: 9216, totalSize: 9216 + 4, parts: [], saves: [savePath],
    }],
    clips: [{ name: 'Boss Fight', folder: clipFolder, videos: 1, images: 0, size: 28 }],
    machine: 'TEST-PC',
  });

  assert.equal(result.cancelled, false);
  assert.equal(result.ok, 3);
  assert.deepEqual(result.problems, []);

  const vault = path.join(destination, 'Husk');
  const emuRoot = path.join(vault, 'Emulators', 'Dolphin');
  const emuManifest = JSON.parse(await fs.readFile(path.join(emuRoot, 'manifest.json'), 'utf8'));
  assert.equal(emuManifest.kind, 'emulator');
  assert.equal(emuManifest.name, 'Dolphin');
  assert.equal(emuManifest.saves.length, 2);
  assert.equal(emuManifest.saves[0].dir, 'program');
  assert.equal(emuManifest.saves[1].dir, 'data1');
  assert.ok(await exists(path.join(emuRoot, 'program', 'dolphin.exe')));
  assert.equal(await exists(path.join(emuRoot, 'program', 'Cache')), false);

  const romRoot = path.join(vault, 'ROMs', 'Game Boy Advance');
  const romManifest = JSON.parse(await fs.readFile(path.join(romRoot, 'manifest.json'), 'utf8'));
  assert.equal(romManifest.kind, 'roms');
  assert.equal(romManifest.files.length, 2);
  assert.ok(await exists(path.join(romRoot, 'Zelda', 'Zelda - The Minish Cap (USA).gba')));
  assert.ok(await exists(path.join(romRoot, 'Zelda', 'Zelda - The Minish Cap (USA).sav')));
  assert.ok(await exists(path.join(romRoot, '_catalog.txt')));

  const clipRoot = path.join(vault, 'Clips', 'Boss Fight');
  const clipManifest = JSON.parse(await fs.readFile(path.join(clipRoot, 'manifest.json'), 'utf8'));
  assert.equal(clipManifest.kind, 'clips');
  assert.equal(clipManifest.saves[0].dir, 'files');
  assert.ok(clipManifest.saves[0].size > 0);
  assert.ok(await exists(path.join(clipRoot, 'files', 'Fight.mp4')));
  assert.ok(await exists(path.join(clipRoot, 'files', 'Fight_mic.m4a')));

  for (const root of [emuRoot, romRoot, clipRoot]) {
    const verification = await verifyBackup(root);
    assert.equal(verification.complete, true, verification.summary);
  }
});
