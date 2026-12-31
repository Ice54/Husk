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

test('suite theme file seeds fresh profiles and follows updates while suite-managed', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-suite-theme-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const appData = path.join(temp, 'Roaming');
  const suiteDir = path.join(appData, 'PowerTools');
  await fs.mkdir(suiteDir, { recursive: true });
  const suiteFile = path.join(suiteDir, 'suite-theme.json');
  await fs.writeFile(suiteFile, JSON.stringify({ version: 1, theme: 'powertools-obsidian', source: 'powertools-alltools' }), 'utf8');
  const store = createSettingsStore(path.join(temp, 'Husk'), appData);
  const first = await store.load();
  assert.equal(first.preferences.theme, 'obsidian');
  assert.equal(first.preferences.themeSource, 'suite');
  await store.save(first);
  await fs.writeFile(suiteFile, JSON.stringify({ theme: 'powertools-alabaster' }), 'utf8');
  const refreshed = await store.load();
  assert.equal(refreshed.preferences.theme, 'alabaster');
  assert.equal(refreshed.preferences.themeSource, 'suite');
  // A theme chosen in Husk overrides the suite file.
  refreshed.preferences.theme = 'dark';
  refreshed.preferences.themeSource = 'user';
  await store.save(refreshed);
  await fs.writeFile(suiteFile, JSON.stringify({ theme: 'powertools-obsidian' }), 'utf8');
  const pinned = await store.load();
  assert.equal(pinned.preferences.theme, 'dark');
  assert.equal(pinned.preferences.themeSource, 'user');
});

test('existing settings keep their saved theme when a suite theme appears later', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-suite-existing-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const appData = path.join(temp, 'Roaming');
  const userData = path.join(temp, 'Husk');
  await fs.mkdir(userData, { recursive: true });
  await fs.writeFile(path.join(userData, 'settings.json'), JSON.stringify({ preferences: { theme: 'dark' } }), 'utf8');
  await fs.mkdir(path.join(appData, 'PowerTools'), { recursive: true });
  await fs.writeFile(path.join(appData, 'PowerTools', 'suite-theme.json'), JSON.stringify({ theme: 'husk-amber' }), 'utf8');
  const store = createSettingsStore(userData, appData);
  const loaded = await store.load();
  assert.equal(loaded.preferences.theme, 'dark');
  assert.equal(loaded.preferences.themeSource, 'user');
  await fs.writeFile(path.join(appData, 'PowerTools', 'suite-theme.json'), JSON.stringify({ theme: 'bad-theme' }), 'utf8');
  const invalid = await store.load();
  assert.equal(invalid.preferences.theme, 'dark');
});

test('suite theme mapping accepts canonical and short ids and rejects junk', () => {
  const { mapSuiteTheme, suiteThemePath } = require('../electron/services/suite-theme.cjs');
  assert.equal(mapSuiteTheme('husk-amber'), 'dark');
  assert.equal(mapSuiteTheme('powertools-obsidian'), 'obsidian');
  assert.equal(mapSuiteTheme('Powertools-Alabaster'), 'alabaster');
  assert.equal(mapSuiteTheme('obsidian'), 'obsidian');
  assert.equal(mapSuiteTheme('neon'), '');
  assert.equal(mapSuiteTheme(''), '');
  assert.match(suiteThemePath('C:\\AppData'), /PowerTools[\\/]suite-theme\.json$/);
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
