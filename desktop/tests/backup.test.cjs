const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { backupGames, vaultRoot, safeName, tokenizePath } = require('../electron/services/backup.cjs');
const { verifyBackup } = require('../electron/services/backup-service.cjs');

async function makeGame(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-backup-write-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const install = path.join(base, 'Game Install');
  const save = path.join(base, 'Save Folder');
  await fs.mkdir(path.join(install, 'bin'), { recursive: true });
  await fs.writeFile(path.join(install, 'game.exe'), 'binary');
  await fs.writeFile(path.join(install, 'bin', 'data.bin'), 'data-data');
  await fs.mkdir(path.join(save, 'profile'), { recursive: true });
  await fs.writeFile(path.join(save, 'profile', 'save.dat'), 'save');
  return {
    base,
    game: {
      provider: 'Steam', name: 'Sample: Game', id: '440', installPath: install, installFolder: 'Sample Game',
      launcherFile: '', size: 13, saves: [{ folder: save, source: 'Save folder', selected: true }],
    },
  };
}

test('vaultRoot and safeName keep the legacy layout', () => {
  assert.equal(vaultRoot('D:\\Backups'), path.join('D:\\Backups', 'Husk'));
  assert.equal(vaultRoot('D:\\Backups\\Husk'), 'D:\\Backups\\Husk');
  assert.equal(vaultRoot('F:\\'), 'F:\\');
  assert.equal(safeName('Sample: Game?'), 'Sample_ Game_');
  assert.equal(safeName('...'), 'Item');
});

test('tokenizePath replaces the profile and ProgramData prefixes', () => {
  const environment = { profile: 'C:\\Users\\Test', programData: 'C:\\ProgramData' };
  assert.equal(tokenizePath('C:\\Users\\Test\\Saved Games\\Game', environment), '%USERPROFILE%\\Saved Games\\Game');
  assert.equal(tokenizePath('C:\\ProgramData\\Game', environment), '%PROGRAMDATA%\\Game');
  assert.equal(tokenizePath('D:\\Games\\Game', environment), 'D:\\Games\\Game');
});

test('backupGames copies game and saves, then produces a verifiable manifest', async (t) => {
  const { base, game } = await makeGame(t);
  const destination = path.join(base, 'Destination');
  const result = await backupGames({ destination, games: [game], machine: 'TEST-PC' });
  assert.equal(result.cancelled, false);
  assert.equal(result.ok, 1);
  assert.deepEqual(result.problems, []);

  const vault = path.join(destination, 'Husk');
  assert.equal(result.vault, vault);
  assert.ok(await fs.stat(path.join(vault, '_READ ME FIRST.txt')));
  assert.ok(await fs.stat(path.join(vault, 'PC Games', 'Steam', 'Sample_ Game')));

  const root = path.join(vault, 'PC Games', 'Steam', 'Sample_ Game');
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.tool, 'Husk');
  assert.equal(manifest.kind, 'pcgame');
  assert.equal(manifest.name, 'Sample: Game');
  assert.equal(manifest.hasGame, true);
  assert.equal(manifest.complete, true);
  assert.equal(manifest.machine, 'TEST-PC');
  assert.equal(manifest.saves.length, 1);
  assert.equal(manifest.saves[0].label, 'Save folder');
  assert.equal(manifest.saves[0].size, Buffer.byteLength('save'));
  assert.equal(manifest.gameSize, Buffer.byteLength('binary') + Buffer.byteLength('data-data'));
  assert.equal(manifest.integrityComplete, true);
  assert.equal(manifest.integrityFileCount, 3);
  assert.ok(await fs.stat(path.join(root, '_about.txt')));

  const verification = await verifyBackup(root);
  assert.equal(verification.hasErrors, false);
  assert.equal(verification.complete, true);
  assert.equal(verification.checked, manifest.integrityFileCount);
});

test('backupGames can copy only save data', async (t) => {
  const { base, game } = await makeGame(t);
  const destination = path.join(base, 'Destination');
  const result = await backupGames({ destination, games: [game], includeGame: false, includeSaves: true });
  assert.equal(result.ok, 1);
  const root = path.join(destination, 'Husk', 'PC Games', 'Steam', 'Sample_ Game');
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.hasGame, undefined);
  assert.equal(manifest.saves.length, 1);
  await assert.rejects(fs.stat(path.join(root, 'game')));
  assert.equal((await verifyBackup(root)).hasErrors, false);
});

test('backupGames honors the cancel flag before copying', async (t) => {
  const { base, game } = await makeGame(t);
  const result = await backupGames({ destination: path.join(base, 'Destination'), games: [game], isCancelled: () => true });
  assert.equal(result.cancelled, true);
  assert.equal(result.ok, 0);
});

test('backupGames records missing install folders as problems', async (t) => {
  const { base, game } = await makeGame(t);
  await fs.rm(game.installPath, { recursive: true, force: true });
  const result = await backupGames({ destination: path.join(base, 'Destination'), games: [game] });
  assert.deepEqual(result.problems, ['Sample: Game']);
  assert.equal(result.ok, 0);
  const root = path.join(result.vault, 'PC Games', 'Steam', 'Sample_ Game');
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.complete, false);
});
