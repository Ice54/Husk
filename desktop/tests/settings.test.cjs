const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSettingsStore, emptySettings, parseLegacy } = require('../electron/services/settings.cjs');

test('parseLegacy maps old GameVault/Husk settings and de-duplicates folders', () => {
  const settings = parseLegacy([
    'dest=D:\\Backups',
    'lastbackup=2026-01-02 03:04',
    'lastinfo=Backed up 2 items',
    'gridkey=sample-key',
    'custom=D:\\Games',
    'custom=D:\\Games',
    'emu=D:\\Emulators',
    'rom=E:\\ROMs',
    'clip=F:\\Captures',
  ].join('\n'));
  assert.equal(settings.destination, 'D:\\Backups');
  assert.equal(settings.lastBackup, '2026-01-02 03:04');
  assert.equal(settings.lastInfo, 'Backed up 2 items');
  assert.equal(settings.gridKey, 'sample-key');
  assert.deepEqual(settings.folders.games, ['D:\\Games']);
  assert.deepEqual(settings.folders.emulators, ['D:\\Emulators']);
  assert.deepEqual(settings.folders.roms, ['E:\\ROMs']);
  assert.deepEqual(settings.folders.clips, ['F:\\Captures']);
});

test('settings store loads defaults and atomically persists values', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-settings-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const store = createSettingsStore(path.join(temp, 'Husk'), path.join(temp, 'Roaming'));
  assert.deepEqual(await store.load(), emptySettings());
  const next = emptySettings();
  next.destination = path.join(temp, 'Backups');
  next.folders.games.push(path.join(temp, 'Games'));
  await store.save(next);
  assert.deepEqual(await store.load(), next);
});

test('settings store imports the old GameVault settings file', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-migrate-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const appData = path.join(temp, 'Roaming');
  const oldDir = path.join(appData, 'GameVault');
  await fs.mkdir(oldDir, { recursive: true });
  await fs.writeFile(path.join(oldDir, 'settings.txt'), 'dest=G:\\HuskBackup\ncustom=C:\\OldGame', 'utf8');
  const store = createSettingsStore(path.join(temp, 'Husk'), appData);
  const migrated = await store.load();
  assert.equal(migrated.destination, 'G:\\HuskBackup');
  assert.deepEqual(migrated.folders.games, ['C:\\OldGame']);
  assert.equal(JSON.parse(await fs.readFile(path.join(temp, 'Husk', 'settings.json'), 'utf8')).destination, 'G:\\HuskBackup');
});
