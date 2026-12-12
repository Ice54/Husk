const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');

// Provider order copied from backend/Core.cs so the Library keeps the same grouping.
const providerOrder = ['Steam', 'Epic', 'GOG', 'Ubisoft', 'EA', 'Xbox', 'Rockstar', 'Amazon', 'Prism', 'Minecraft', 'CurseForge', 'itch.io', 'Other', 'Custom'];
const scanVersion = 2;

// Folder under a drive root -> launcher label.
const gameRoots = [
  ['Epic Games', 'Epic'],
  ['Program Files\\Epic Games', 'Epic'],
  ['GOG Games', 'GOG'],
  ['GOG Galaxy\\Games', 'GOG'],
  ['Program Files (x86)\\GOG Galaxy\\Games', 'GOG'],
  ['Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\games', 'Ubisoft'],
  ['Ubisoft Game Launcher\\games', 'Ubisoft'],
  ['Program Files\\Ubisoft\\Ubisoft Game Launcher\\games', 'Ubisoft'],
  ['Program Files\\EA Games', 'EA'],
  ['EA Games', 'EA'],
  ['Origin Games', 'EA'],
  ['Program Files (x86)\\Origin Games', 'EA'],
  ['XboxGames', 'Xbox'],
  ['Rockstar Games', 'Rockstar'],
  ['Program Files\\Rockstar Games', 'Rockstar'],
  ['Amazon Games\\Library', 'Amazon'],
  ['Games', 'Other'],
];

const ignoredFolders = new Set([
  'launcher', 'social club', 'redistributables', '_commonredist', 'installer', 'downloads', 'steam',
  'steamlibrary', 'epic games', 'common', 'directx', 'support', 'temp', '$recycle.bin',
  'system volume information', 'epic online services',
]);

const steamGuesses = ['SteamLibrary', 'Steam', 'Games\\Steam', 'Games\\SteamLibrary', 'Program Files (x86)\\Steam', 'Program Files\\Steam'];

function normalize(value) {
  return path.resolve(value).replace(/[\\/]+$/, '').toLowerCase();
}

function providerRank(provider) {
  const index = providerOrder.indexOf(provider);
  return index < 0 ? 99 : index;
}

async function directoryExists(directory) {
  try { return (await fs.stat(directory)).isDirectory(); } catch { return false; }
}

async function listSubdirectories(directory) {
  try {
    return (await fs.readdir(directory, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  } catch { return []; }
}

async function readTextFile(file) {
  try { return await fs.readFile(file, 'utf8'); } catch { return null; }
}

function unescapeSteamPath(value) {
  return value.replace(/\\\\/g, '\\').replace(/\\\//g, '/');
}

function acfValue(text, key) {
  const match = new RegExp(`"${key}"\\s+"([^"]*)"`, 'i').exec(text);
  return match ? match[1] : '';
}

function parseSteamManifest(text) {
  return {
    name: acfValue(text, 'name'),
    installDir: acfValue(text, 'installdir'),
    appId: acfValue(text, 'appid'),
    size: Number(acfValue(text, 'SizeOnDisk')) || 0,
  };
}

function parseVdfLibraries(text) {
  const libraries = [];
  const pattern = /"path"\s+"([^"]+)"/gi;
  let match;
  while ((match = pattern.exec(text)) !== null) libraries.push(unescapeSteamPath(match[1]));
  return libraries;
}

// Normalized name used by the C# SaveFinder: lowercase letters/digits, minus a leading "the".
function normalizeName(value) {
  const clean = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean.startsWith('the') && clean.length > 6 ? clean.slice(3) : clean;
}

function parseRegistryTree(text) {
  const rows = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^HKEY_/i.test(trimmed)) { current = { key: trimmed, values: {} }; rows.push(current); continue; }
    const match = /^\s+(\S.*?)\s{2,}REG_\w+\s{2,}(.*)$/.exec(line);
    if (match && current) current.values[match[1].trim()] = match[2];
  }
  return rows;
}

function registryKeyName(key) {
  return key.split('\\').filter(Boolean).pop() || '';
}

function queryRegistry(args) {
  return new Promise((resolve) => {
    execFile('reg', args, { windowsHide: true, timeout: 5000 }, (error, stdout) => resolve(error ? '' : stdout));
  });
}

async function findSteamRoot() {
  if (process.platform !== 'win32') return null;
  const candidates = [
    ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
    ['query', 'HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', '/v', 'InstallPath'],
    ['query', 'HKLM\\SOFTWARE\\Valve\\Steam', '/v', 'InstallPath'],
  ];
  for (const args of candidates) {
    const output = await queryRegistry(args);
    const match = /REG_SZ\s+(.+)/i.exec(output);
    if (!match) continue;
    const value = match[1].trim().replace(/\//g, '\\');
    if (await directoryExists(value)) return value;
  }
  return null;
}

function createCollector() {
  const games = [];
  const notes = [];
  const watchPaths = [];
  const seen = new Set();
  const watched = new Set();

  return {
    games,
    notes,
    watchPaths,
    async add(game) {
      if (!game.installPath || !(await directoryExists(game.installPath))) return false;
      const key = normalize(game.installPath);
      if (seen.has(key)) return false;
      seen.add(key);
      if (!game.name) game.name = path.basename(game.installPath) || 'Game';
      if (!game.installFolder) game.installFolder = path.basename(game.installPath) || 'Game';
      games.push({
        provider: game.provider || 'Other',
        name: game.name,
        id: game.id || '',
        installPath: path.resolve(game.installPath),
        installFolder: game.installFolder,
        launcherFile: game.launcherFile || '',
        steamAppsDir: game.steamAppsDir || '',
        artName: game.artName || '',
        artId: game.artId || '',
        size: Number(game.size) || 0,
        saves: Array.isArray(game.saves) ? game.saves : [],
      });
      return true;
    },
    note(message) {
      if (message) notes.push(message);
    },
    watch(directory) {
      if (!directory) return;
      const key = normalize(directory);
      if (watched.has(key)) return;
      watched.add(key);
      watchPaths.push(path.resolve(directory));
    },
  };
}

async function addSaveFolder(collector, game, folder, source) {
  if (!folder || !(await directoryExists(folder))) return;
  const key = normalize(folder);
  if (game.saves.some((save) => normalize(save.folder) === key)) return;
  game.saves.push({ folder: path.resolve(folder), source });
  collector.watch(folder);
}

async function scanSteamLibraries(collector, steamRoot, drives) {
  const libraries = [];
  const seenLibraries = new Set();
  const addLibrary = (directory) => {
    if (!directory) return;
    const key = normalize(directory);
    if (seenLibraries.has(key)) return;
    seenLibraries.add(key);
    libraries.push(directory);
  };

  if (steamRoot) {
    addLibrary(path.join(steamRoot, 'steamapps'));
    const vdf = await readTextFile(path.join(steamRoot, 'steamapps', 'libraryfolders.vdf'));
    if (vdf) {
      for (const library of parseVdfLibraries(vdf)) {
        const steamapps = path.join(library, 'steamapps');
        if (!(await directoryExists(steamapps))) collector.note(`Steam library not available (drive disconnected?): ${library}`);
        addLibrary(steamapps);
      }
    }
  }
  for (const drive of drives) {
    for (const guess of steamGuesses) {
      const candidate = path.join(drive, guess, 'steamapps');
      if (await directoryExists(candidate)) addLibrary(candidate);
    }
  }

  for (const steamapps of libraries) {
    collector.watch(steamapps);
    let files;
    try { files = (await fs.readdir(steamapps)).filter((name) => /^appmanifest_.*\.acf$/i.test(name)); } catch { continue; }
    for (const file of files) {
      const full = path.join(steamapps, file);
      const text = await readTextFile(full);
      if (!text) continue;
      const manifest = parseSteamManifest(text);
      if (!manifest.installDir) continue;
      if (manifest.appId === '228980' || manifest.name.startsWith('Proton') || manifest.name.startsWith('Steam Linux Runtime') || manifest.name.startsWith('Steamworks Common')) continue;
      const installed = await collector.add({
        provider: 'Steam',
        name: manifest.name,
        id: manifest.appId,
        artId: manifest.appId,
        installFolder: manifest.installDir,
        installPath: path.join(steamapps, 'common', manifest.installDir),
        launcherFile: full,
        steamAppsDir: steamapps,
        size: manifest.size,
      });
      if (!installed) continue;
      const game = collector.games[collector.games.length - 1];
      await attachSteamUserdata(collector, game, steamRoot);
    }
  }
}

async function attachSteamUserdata(collector, game, steamRoot) {
  if (!steamRoot || !game.id) return;
  const userdata = path.join(steamRoot, 'userdata');
  for (const entry of await listSubdirectories(userdata)) {
    const folder = path.join(userdata, entry.name, game.id);
    if (await directoryExists(folder)) {
      game.saves.push({ folder: path.resolve(folder), source: 'Steam userdata / cloud saves' });
      collector.watch(folder);
    }
  }
}

async function scanRegistryLaunchers(collector) {
  if (process.platform !== 'win32') return;

  const gog = parseRegistryTree(await queryRegistry(['query', 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', '/s']));
  for (const row of gog) {
    if (!row.values.path) continue;
    if (row.values.dependsOn) continue;
    await collector.add({ provider: 'GOG', name: row.values.gameName || '', id: registryKeyName(row.key), installPath: row.values.path });
  }

  const ubisoft = parseRegistryTree(await queryRegistry(['query', 'HKLM\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs', '/s']));
  for (const row of ubisoft) {
    if (!row.values.InstallDir) continue;
    await collector.add({ provider: 'Ubisoft', id: registryKeyName(row.key), installPath: row.values.InstallDir.replace(/\//g, '\\') });
  }

  for (const root of ['HKLM\\SOFTWARE\\WOW6432Node\\EA Games', 'HKLM\\SOFTWARE\\WOW6432Node\\Electronic Arts']) {
    const rows = parseRegistryTree(await queryRegistry(['query', root, '/s']));
    for (const row of rows) {
      const installPath = row.values['Install Dir'] || row.values.InstallDir;
      if (!installPath) continue;
      await collector.add({ provider: 'EA', name: row.values.DisplayName || '', id: registryKeyName(row.key), installPath });
    }
  }
}

async function scanEpic(collector, programData) {
  const directory = path.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  if (!(await directoryExists(directory))) return;
  collector.watch(directory);
  let files;
  try { files = (await fs.readdir(directory)).filter((name) => name.toLowerCase().endsWith('.item')); } catch { return; }
  for (const file of files) {
    const text = await readTextFile(path.join(directory, file));
    if (!text) continue;
    let manifest;
    try { manifest = JSON.parse(text); } catch { continue; }
    const appName = String(manifest.AppName || '');
    const mainApp = String(manifest.MainGameAppName || '');
    if (mainApp && appName && mainApp !== appName) continue;
    const installLocation = String(manifest.InstallLocation || '').replace(/\//g, '\\');
    if (!installLocation) continue;
    await collector.add({
      provider: 'Epic',
      name: String(manifest.DisplayName || ''),
      id: appName,
      installPath: installLocation,
      launcherFile: path.join(directory, file),
      size: Number(manifest.InstallSize) || 0,
    });
  }
}

async function scanWellKnownFolders(collector, drives) {
  for (const drive of drives) {
    for (const [relative, provider] of gameRoots) {
      const root = path.join(drive, relative);
      if (!(await directoryExists(root))) continue;
      collector.watch(root);
      for (const entry of await listSubdirectories(root)) {
        if (ignoredFolders.has(entry.name.toLowerCase())) continue;
        await collector.add({ provider, name: entry.name, installPath: path.join(root, entry.name) });
      }
    }
  }
}

async function scanMinecraftLaunchers(collector, drives, paths) {
  const bases = [path.join(paths.roaming, 'PrismLauncher'), path.join(paths.roaming, 'PolyMC'), path.join(paths.roaming, 'MultiMC')];
  const portableNames = ['PrismLauncher', 'Prism Launcher', 'MultiMC', 'PolyMC', 'Games\\PrismLauncher', 'Games\\MultiMC', 'Games\\Minecraft'];
  for (const drive of drives) for (const name of portableNames) bases.push(path.join(drive, name));
  const done = new Set();
  for (const base of bases) {
    if (!(await directoryExists(base))) continue;
    const key = normalize(base);
    if (done.has(key)) continue;
    done.add(key);
    await scanPrismBase(collector, base);
  }

  const curseForge = path.join(paths.documents, 'curseforge', 'minecraft', 'Instances');
  for (const entry of await listSubdirectories(curseForge)) {
    const installPath = path.join(curseForge, entry.name);
    const added = await collector.add({ provider: 'CurseForge', name: `Minecraft - ${entry.name}`, artName: 'Minecraft', installPath });
    if (added) await addSaveFolder(collector, collector.games[collector.games.length - 1], path.join(installPath, 'saves'), 'Minecraft worlds');
  }

  const java = path.join(paths.roaming, '.minecraft');
  if ((await directoryExists(path.join(java, 'saves'))) || (await directoryExists(path.join(java, 'versions')))) {
    const added = await collector.add({ provider: 'Minecraft', name: 'Minecraft Java Edition', artName: 'Minecraft', installPath: java });
    if (added) {
      const game = collector.games[collector.games.length - 1];
      await addSaveFolder(collector, game, path.join(java, 'saves'), 'Worlds');
      await addSaveFolder(collector, game, path.join(java, 'resourcepacks'), 'Resource packs');
      await addSaveFolder(collector, game, path.join(java, 'shaderpacks'), 'Shader packs');
      await addSaveFolder(collector, game, path.join(java, 'screenshots'), 'Screenshots');
    }
  }

  const bedrock = path.join(paths.local, 'Packages', 'Microsoft.MinecraftUWP_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang');
  if (await directoryExists(bedrock)) {
    const added = await collector.add({ provider: 'Minecraft', name: 'Minecraft Bedrock Edition', artName: 'Minecraft', installPath: bedrock });
    if (added) {
      const game = collector.games[collector.games.length - 1];
      await addSaveFolder(collector, game, path.join(bedrock, 'minecraftWorlds'), 'Worlds');
      await addSaveFolder(collector, game, path.join(bedrock, 'behavior_packs'), 'Behavior packs');
      await addSaveFolder(collector, game, path.join(bedrock, 'resource_packs'), 'Resource packs');
    }
  }

  for (const root of [path.join(paths.roaming, 'itch', 'apps'), path.join(paths.local, 'itch', 'apps')]) {
    for (const entry of await listSubdirectories(root)) {
      await collector.add({ provider: 'itch.io', name: entry.name, installPath: path.join(root, entry.name) });
    }
  }
}

async function scanPrismBase(collector, base) {
  let instances = path.join(base, 'instances');
  for (const config of ['prismlauncher.cfg', 'polymc.cfg', 'multimc.cfg']) {
    const text = await readTextFile(path.join(base, config));
    if (!text) continue;
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith('InstanceDir=')) continue;
      const value = line.slice('InstanceDir='.length).trim().replace(/\//g, '\\');
      if (value) instances = path.isAbsolute(value) ? value : path.join(base, value);
    }
  }
  for (const entry of await listSubdirectories(instances)) {
    if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
    const folder = path.join(instances, entry.name);
    const cfg = await readTextFile(path.join(folder, 'instance.cfg'));
    if (!cfg && !(await directoryExists(path.join(folder, 'mmc-pack.json')))) continue;
    let name = entry.name;
    if (cfg) for (const line of cfg.split(/\r?\n/)) if (line.startsWith('name=')) { name = line.slice(5).trim() || name; break; }
    const added = await collector.add({ provider: 'Prism', name: `Minecraft - ${name}`, artName: 'Minecraft', installPath: folder, installFolder: entry.name });
    if (!added) continue;
    const game = collector.games[collector.games.length - 1];
    await addSaveFolder(collector, game, path.join(folder, 'minecraft', 'saves'), 'Minecraft worlds');
    await addSaveFolder(collector, game, path.join(folder, '.minecraft', 'saves'), 'Minecraft worlds');
  }
}

async function scanCustomFolders(collector, customFolders) {
  for (const folder of customFolders) {
    if (!(await directoryExists(folder))) { collector.note(`Custom folder not available: ${folder}`); continue; }
    collector.watch(folder);
    collector.watch(path.dirname(path.resolve(folder)));
    await collector.add({ provider: 'Custom', name: path.basename(folder), installPath: folder });
  }
}

const saveFinderSkip = new Set([
  'microsoft', 'google', 'packages', 'temp', 'programs', 'steam', 'epicgameslauncher', 'nvidia', 'nvidia corporation',
  'amd', 'intel', 'discord', 'mozilla', 'apple', 'apple computer', 'adobe', 'comms', 'connecteddevicesplatform',
  'd3dscache', 'crashdumps', 'placeholdertilelogofolder', 'package cache', 'squirreltemp', 'pip', 'npm',
  'epic', 'unrealengine', 'unrealenginelauncher', 'husk', 'gamevault', 'docker', 'jetbrains', 'slack', 'zoom',
]);

function isUnder(child, parent) {
  const normalizedChild = path.resolve(child).toLowerCase();
  const normalizedParent = path.resolve(parent).toLowerCase().replace(/[\\/]+$/, '');
  return normalizedChild.startsWith(`${normalizedParent}${path.sep}`);
}

async function buildSaveIndex(paths) {
  const roots = [
    paths.documents,
    path.join(paths.documents || '', 'My Games'),
    path.join(paths.profile || '', 'Saved Games'),
    paths.local,
    path.join(paths.profile || '', 'AppData', 'LocalLow'),
    paths.roaming,
    paths.publicDocuments,
    paths.programData,
  ];
  const index = [];
  const done = new Set();
  for (const root of roots) {
    if (!root || !(await directoryExists(root))) continue;
    const key = normalize(root);
    if (done.has(key)) continue;
    done.add(key);
    for (const first of await listSubdirectories(root)) {
      if (saveFinderSkip.has(first.name.toLowerCase())) continue;
      const firstPath = path.join(root, first.name);
      index.push({ norm: normalizeName(first.name), full: firstPath });
      for (const second of await listSubdirectories(firstPath)) index.push({ norm: normalizeName(second.name), full: path.join(firstPath, second.name) });
    }
  }
  return index;
}

async function attachSaveFolders(games, paths) {
  const index = await buildSaveIndex(paths);
  for (const game of games) {
    const keys = [];
    const nameKey = normalizeName(game.name);
    const folderKey = normalizeName(game.installFolder);
    if (nameKey.length >= 3) keys.push(nameKey);
    if (folderKey.length >= 3 && folderKey !== nameKey) keys.push(folderKey);
    if (keys.length === 0) continue;

    const found = [];
    for (const entry of index) {
      if (entry.norm.length < 3) continue;
      let kind = 0;
      for (const key of keys) {
        if (entry.norm === key) { kind = 1; break; }
        if (key.length >= 6 && entry.norm.length >= 6 && (entry.norm.startsWith(key) || key.startsWith(entry.norm))) kind = 2;
      }
      if (kind === 0) continue;
      found.push({ folder: entry.full, selected: kind === 1, source: kind === 1 ? 'Save folder' : 'Possible match (similar name)' });
    }

    found.sort((a, b) => Number(b.selected) - Number(a.selected) || a.folder.length - b.folder.length);
    for (const save of found) {
      const nested = game.saves.some((kept) => isUnder(save.folder, kept.folder) || normalize(save.folder) === normalize(kept.folder));
      if (!nested) game.saves.push({ folder: save.folder, source: save.source, selected: save.selected });
    }
  }
}

function defaultPaths() {
  const profile = process.env.USERPROFILE || '';
  const publicRoot = process.env.PUBLIC || 'C:\\Users\\Public';
  const roaming = process.env.APPDATA || '';
  return {
    profile,
    roaming,
    local: process.env.LOCALAPPDATA || '',
    documents: path.join(profile, 'Documents'),
    publicDocuments: path.join(publicRoot, 'Documents'),
    programData: process.env.ProgramData || 'C:\\ProgramData',
  };
}

async function scanGames(options = {}) {
  const drives = (options.drives || []).filter(Boolean);
  const paths = { ...defaultPaths(), ...(options.paths || {}) };
  const collector = createCollector();
  const steamRoot = options.steamRoot !== undefined ? options.steamRoot : await findSteamRoot();

  try { await scanSteamLibraries(collector, steamRoot, drives); } catch (error) { collector.note(`Steam scan problem: ${error.message}`); }
  try { await scanEpic(collector, paths.programData); } catch (error) { collector.note(`Epic scan problem: ${error.message}`); }
  if (options.registry !== false) await scanRegistryLaunchers(collector);
  await scanWellKnownFolders(collector, drives);
  try { await scanMinecraftLaunchers(collector, drives, paths); } catch (error) { collector.note(`Launcher scan problem: ${error.message}`); }
  await scanCustomFolders(collector, options.customFolders || []);
  if (options.saveFinder !== false) await attachSaveFolders(collector.games, paths);

  collector.games.sort((a, b) => providerRank(a.provider) - providerRank(b.provider)
    || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  return { games: collector.games, notes: collector.notes, watchPaths: collector.watchPaths, steamRoot: steamRoot || '' };
}

function scoreDriveSignature(drives) {
  return drives.slice().sort().join('|').toLowerCase();
}

module.exports = { scanGames, scanVersion, parseSteamManifest, parseVdfLibraries, parseRegistryTree, normalizeName, attachSaveFolders, providerRank, gameRoots, ignoredFolders, scoreDriveSignature, defaultPaths };
