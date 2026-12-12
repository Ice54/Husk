const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { scanGames, parseSteamManifest, parseVdfLibraries, parseRegistryTree, attachSaveFolders, scoreDriveSignature } = require('../electron/services/scanner.cjs');

async function makeRoot(t, prefix) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  return temp;
}

async function makePaths(t) {
  const base = await makeRoot(t, 'husk-node-scan-');
  const paths = {
    programData: path.join(base, 'ProgramData'),
    roaming: path.join(base, 'Roaming'),
    local: path.join(base, 'Local'),
    documents: path.join(base, 'Documents'),
    profile: path.join(base, 'Profile'),
    publicDocuments: path.join(base, 'Public', 'Documents'),
  };
  await Promise.all(Object.values(paths).map((directory) => fs.mkdir(directory, { recursive: true })));
  return { base, paths };
}

const steamManifest = (appId, name, installDir, size) => `"AppState"\n{\n\t"appid"\t\t"${appId}"\n\t"name"\t\t"${name}"\n\t"installdir"\t\t"${installDir}"\n\t"SizeOnDisk"\t\t"${size}"\n}`;

test('parses Steam app manifests and library folders', () => {
  assert.deepEqual(parseSteamManifest(steamManifest('440', 'Team Fortress 2', 'Team Fortress 2', '1234')), {
    name: 'Team Fortress 2', installDir: 'Team Fortress 2', appId: '440', size: 1234,
  });
  assert.deepEqual(parseVdfLibraries('"libraryfolders"\n{\n  "1"\n  {\n    "path"\t\t"D:\\\\SteamLibrary"\n  }\n}'), ['D:\\SteamLibrary']);
});

test('scanGames finds Steam, Epic, well-known folders, and skips tooling', async (t) => {
  const { base, paths } = await makePaths(t);
  const drive = path.join(base, 'Drive');
  const steamapps = path.join(drive, 'SteamLibrary', 'steamapps');
  await fs.mkdir(path.join(steamapps, 'common', 'Team Fortress 2'), { recursive: true });
  await fs.mkdir(path.join(steamapps, 'common', 'Proton 9.0'), { recursive: true });
  await fs.writeFile(path.join(steamapps, 'appmanifest_440.acf'), steamManifest('440', 'Team Fortress 2', 'Team Fortress 2', '1234'));
  await fs.writeFile(path.join(steamapps, 'appmanifest_228980.acf'), steamManifest('228980', 'Proton 9.0', 'Proton 9.0', '10'));
  const steamRoot = path.join(base, 'Steam');
  await fs.mkdir(path.join(steamRoot, 'userdata', '123', '440', 'remote'), { recursive: true });

  const epicGame = path.join(drive, 'Epic Games', 'Epic Game');
  await fs.mkdir(epicGame, { recursive: true });
  const manifests = path.join(paths.programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  await fs.mkdir(manifests, { recursive: true });
  await fs.writeFile(path.join(manifests, 'epic.item'), JSON.stringify({ DisplayName: 'Epic Game', AppName: 'EpicApp', InstallLocation: epicGame.replace(/\\/g, '/'), InstallSize: 2048 }));

  await fs.mkdir(path.join(drive, 'GOG Games', 'GOG Game'), { recursive: true });
  await fs.mkdir(path.join(drive, 'Program Files (x86)', 'Origin Games', 'EA Game'), { recursive: true });
  await fs.mkdir(path.join(drive, 'Games', 'Indie Game'), { recursive: true });
  await fs.mkdir(path.join(drive, 'XboxGames', 'Xbox Game'), { recursive: true });

  const result = await scanGames({ drives: [drive], paths, steamRoot, registry: false, customFolders: [] });
  const byName = Object.fromEntries(result.games.map((game) => [game.name, game]));
  assert.ok(byName['Team Fortress 2']);
  assert.equal(byName['Team Fortress 2'].provider, 'Steam');
  assert.equal(byName['Team Fortress 2'].id, '440');
  assert.equal(byName['Team Fortress 2'].size, 1234);
  assert.deepEqual(byName['Team Fortress 2'].saves.map((save) => save.source), ['Steam userdata / cloud saves']);
  assert.equal(byName['Proton 9.0'], undefined);
  assert.equal(byName['Epic Game'].provider, 'Epic');
  assert.equal(byName['Epic Game'].size, 2048);
  assert.equal(byName['GOG Game'].provider, 'GOG');
  assert.equal(byName['EA Game'].provider, 'EA');
  assert.equal(byName['Xbox Game'].provider, 'Xbox');
  assert.equal(byName['Indie Game'].provider, 'Other');
  const providers = result.games.map((game) => game.provider);
  assert.deepEqual(providers, ['Steam', 'Epic', 'GOG', 'EA', 'Xbox', 'Other']);
});

test('scanGames skips Epic DLC manifests', async (t) => {
  const { base, paths } = await makePaths(t);
  const game = path.join(base, 'Drive', 'Epic Games', 'Base Game');
  await fs.mkdir(game, { recursive: true });
  const manifests = path.join(paths.programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  await fs.mkdir(manifests, { recursive: true });
  await fs.writeFile(path.join(manifests, 'dlc.item'), JSON.stringify({ DisplayName: 'Base Game DLC', AppName: 'DlcApp', MainGameAppName: 'BaseApp', InstallLocation: game }));
  await fs.writeFile(path.join(manifests, 'base.item'), JSON.stringify({ DisplayName: 'Base Game', AppName: 'BaseApp', InstallLocation: game }));
  const result = await scanGames({ drives: [base + '\\Drive'], paths, steamRoot: null, registry: false, customFolders: [] });
  assert.deepEqual(result.games.map((item) => item.name), ['Base Game']);
});

test('scanGames finds Minecraft launchers, itch.io, and custom folders', async (t) => {
  const { base, paths } = await makePaths(t);
  const drive = path.join(base, 'Drive');
  await fs.mkdir(drive, { recursive: true });

  const java = path.join(paths.roaming, '.minecraft');
  await fs.mkdir(path.join(java, 'saves'), { recursive: true });
  await fs.mkdir(path.join(java, 'versions'), { recursive: true });

  const prismInstance = path.join(paths.roaming, 'PrismLauncher', 'instances', 'MyPack');
  await fs.mkdir(path.join(prismInstance, 'minecraft', 'saves'), { recursive: true });
  await fs.writeFile(path.join(prismInstance, 'instance.cfg'), 'name=My Pack\n');

  const curseForge = path.join(paths.documents, 'curseforge', 'minecraft', 'Instances', 'PackTwo');
  await fs.mkdir(path.join(curseForge, 'saves'), { recursive: true });

  await fs.mkdir(path.join(paths.roaming, 'itch', 'apps', 'Itch Game'), { recursive: true });

  const custom = path.join(base, 'Portable Game');
  await fs.mkdir(custom, { recursive: true });

  const result = await scanGames({ drives: [drive], paths, steamRoot: null, registry: false, customFolders: [custom] });
  const byName = Object.fromEntries(result.games.map((game) => [game.name, game]));
  assert.equal(byName['Minecraft Java Edition'].provider, 'Minecraft');
  assert.equal(byName['Minecraft Java Edition'].saves[0].source, 'Worlds');
  assert.ok(byName['Minecraft Java Edition'].saves.some((save) => save.source === 'Save folder'));
  assert.equal(byName['Minecraft - My Pack'].provider, 'Prism');
  assert.equal(byName['Minecraft - My Pack'].saves[0].source, 'Minecraft worlds');
  assert.equal(byName['Minecraft - PackTwo'].provider, 'CurseForge');
  assert.equal(byName['Itch Game'].provider, 'itch.io');
  assert.equal(byName['Portable Game'].provider, 'Custom');
});

test('scanGames de-duplicates the same install path across sources', async (t) => {
  const { base, paths } = await makePaths(t);
  const shared = path.join(base, 'Drive', 'Games', 'Shared Game');
  await fs.mkdir(shared, { recursive: true });
  const result = await scanGames({ drives: [path.join(base, 'Drive')], paths, steamRoot: null, registry: false, customFolders: [shared] });
  assert.equal(result.games.filter((game) => game.name === 'Shared Game').length, 1);
});

test('attachSaveFolders matches exact and similar save folders without nesting duplicates', async (t) => {
  const { base, paths } = await makePaths(t);
  const exact = path.join(paths.documents, 'My Games', 'Hollow Knight');
  const similar = path.join(paths.roaming, 'Hollow Knight Silksong');
  await fs.mkdir(exact, { recursive: true });
  await fs.mkdir(path.join(exact, 'nested'), { recursive: true });
  await fs.mkdir(similar, { recursive: true });

  const games = [
    { name: 'Hollow Knight', installFolder: 'Hollow Knight', saves: [] },
    { name: 'Hollow Knight: Silksong', installFolder: 'Silksong', saves: [{ folder: similar, source: 'Minecraft worlds', selected: true }] },
  ];
  await attachSaveFolders(games, paths);

  assert.deepEqual(games[0].saves.map((save) => save.source), ['Save folder', 'Possible match (similar name)']);
  assert.equal(games[0].saves[0].selected, true);
  assert.equal(games[0].saves[0].folder, exact);
  assert.equal(games[0].saves.filter((save) => save.folder.includes('nested')).length, 0);
  assert.equal(games[1].saves.filter((save) => save.folder === similar).length, 1);
});

test('parseRegistryTree reads GOG-style keys and values', () => {
  const output = [
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\1207660813',
    '    gameName    REG_SZ    The Witcher 3',
    '    path    REG_SZ    D:\\GOG Games\\The Witcher 3',
    '    dependsOn    REG_SZ    1207660812',
    '',
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\1207660812',
    '    gameName    REG_SZ    The Witcher 3 - DLC',
    '    path    REG_SZ    D:\\GOG Games\\The Witcher 3',
  ].join('\r\n');
  const rows = parseRegistryTree(output);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].values.gameName, 'The Witcher 3');
  assert.equal(rows[0].values.path, 'D:\\GOG Games\\The Witcher 3');
  assert.equal(rows[0].values.dependsOn, '1207660812');
});

test('scoreDriveSignature is stable across drive order', () => {
  assert.equal(scoreDriveSignature(['D:\\', 'C:\\']), scoreDriveSignature(['C:\\', 'D:\\']));
});
