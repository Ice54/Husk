const fs = require('node:fs/promises');
const path = require('node:path');
const { defaultPaths } = require('./paths.cjs');

// Port of the ROM identification tables in backend/Emulators.cs.
const systems = new Map();
const extMap = new Map();
const hints = new Map();
const saveExt = new Set(['.sav', '.srm', '.sa1', '.eep', '.fla', '.dsv', '.sv', '.mcr', '.mc', '.mcd', '.brm', '.nv', '.rtc', '.fs']);
const franchises = [];

function sys(id, name, libretro) { systems.set(id, { id, name, libretro }); }
function ext(id, ...exts) { for (const value of exts) extMap.set(value, id); }
function hint(id, ...keys) { for (const key of keys) hints.set(key, id); }
function franchise(name, ...keys) { franchises.push({ name, keys }); }

sys('nes', 'Nintendo NES', 'Nintendo - Nintendo Entertainment System');
sys('snes', 'Super Nintendo', 'Nintendo - Super Nintendo Entertainment System');
sys('n64', 'Nintendo 64', 'Nintendo - Nintendo 64');
sys('gb', 'Game Boy', 'Nintendo - Game Boy');
sys('gbc', 'Game Boy Color', 'Nintendo - Game Boy Color');
sys('gba', 'Game Boy Advance', 'Nintendo - Game Boy Advance');
sys('nds', 'Nintendo DS', 'Nintendo - Nintendo DS');
sys('3ds', 'Nintendo 3DS', 'Nintendo - Nintendo 3DS');
sys('gc', 'GameCube', 'Nintendo - GameCube');
sys('wii', 'Wii', 'Nintendo - Wii');
sys('wiiu', 'Wii U', 'Nintendo - Wii U');
sys('switch', 'Nintendo Switch', 'Nintendo - Nintendo Switch');
sys('genesis', 'Sega Genesis - Mega Drive', 'Sega - Mega Drive - Genesis');
sys('sms', 'Sega Master System', 'Sega - Master System - Mark III');
sys('gg', 'Sega Game Gear', 'Sega - Game Gear');
sys('saturn', 'Sega Saturn', 'Sega - Saturn');
sys('dc', 'Sega Dreamcast', 'Sega - Dreamcast');
sys('ps1', 'PlayStation', 'Sony - PlayStation');
sys('ps2', 'PlayStation 2', 'Sony - PlayStation 2');
sys('psp', 'PlayStation Portable', 'Sony - PlayStation Portable');
sys('pce', 'PC Engine - TurboGrafx', 'NEC - PC Engine - TurboGrafx 16');
sys('a2600', 'Atari 2600', 'Atari - 2600');
sys('disc', 'Disc images (system unknown)', '');

ext('nes', '.nes', '.unf', '.unif'); ext('snes', '.sfc', '.smc', '.fig', '.swc');
ext('n64', '.z64', '.n64', '.v64'); ext('gb', '.gb'); ext('gbc', '.gbc'); ext('gba', '.gba');
ext('nds', '.nds', '.dsi'); ext('3ds', '.3ds', '.cia', '.cxi'); ext('gc', '.gcm');
ext('wii', '.wbfs', '.wad', '.rvz'); ext('wiiu', '.wux', '.wua'); ext('switch', '.nsp', '.xci', '.nsz', '.xcz');
ext('genesis', '.md', '.gen', '.smd'); ext('sms', '.sms'); ext('gg', '.gg'); ext('pce', '.pce');
ext('a2600', '.a26'); ext('psp', '.cso', '.pbp');

hint('nes', 'nes', 'famicom', 'nintendoentertainmentsystem'); hint('snes', 'snes', 'sfc', 'superfamicom', 'supernintendo');
hint('n64', 'n64', 'nintendo64'); hint('gb', 'gb', 'gameboy'); hint('gbc', 'gbc', 'gameboycolor');
hint('gba', 'gba', 'gameboyadvance'); hint('nds', 'nds', 'ds', 'nintendods'); hint('3ds', '3ds', 'nintendo3ds');
hint('gc', 'gc', 'gamecube', 'ngc'); hint('wii', 'wii'); hint('wiiu', 'wiiu'); hint('switch', 'switch', 'nintendoswitch');
hint('genesis', 'genesis', 'megadrive', 'md', 'segagenesis'); hint('sms', 'sms', 'mastersystem', 'segamastersystem');
hint('gg', 'gg', 'gamegear'); hint('saturn', 'saturn', 'segasaturn'); hint('dc', 'dc', 'dreamcast', 'segadreamcast');
hint('ps1', 'psx', 'ps1', 'playstation', 'playstation1'); hint('ps2', 'ps2', 'playstation2');
hint('psp', 'psp', 'playstationportable'); hint('pce', 'pce', 'pcengine', 'turbografx16', 'tg16'); hint('a2600', 'atari2600', 'a2600');

franchise('Pokemon', 'pokemon', 'pokémon', 'pokmon', 'pocketmonster', 'pokepark', 'pokmn');
franchise('Zelda', 'zelda', 'linksawakening', 'ocarinaoftime', 'majorasmask', 'windwaker', 'twilightprincess', 'minishcap', 'alinktothepast', 'oracleofseasons', 'oracleofages', 'skywardsword', 'phantomhourglass', 'spirittracks', 'breathofthewild', 'tearsofthekingdom');
franchise('Smash Bros', 'smashbros', 'supersmash', 'smashbrawl');
franchise('Mario', 'mario', 'luigi', 'wario', 'yoshi');
franchise('Donkey Kong', 'donkeykong');
franchise('Metroid', 'metroid'); franchise('Kirby', 'kirby'); franchise('Fire Emblem', 'fireemblem'); franchise('Animal Crossing', 'animalcrossing');
franchise('Star Fox', 'starfox'); franchise('F-Zero', 'fzero'); franchise('Xenoblade', 'xenoblade'); franchise('Splatoon', 'splatoon'); franchise('Pikmin', 'pikmin');
franchise('Sonic', 'sonic'); franchise('Final Fantasy', 'finalfantasy'); franchise('Dragon Quest', 'dragonquest', 'dragonwarrior');
franchise('Mega Man', 'megaman', 'rockman'); franchise('Castlevania', 'castlevania', 'akumajo'); franchise('Resident Evil', 'residentevil', 'biohazard');
franchise('Metal Gear', 'metalgear'); franchise('Street Fighter', 'streetfighter'); franchise('Mortal Kombat', 'mortalkombat'); franchise('Tekken', 'tekken');
franchise('Crash Bandicoot', 'crashbandicoot', 'crashteamracing', 'crashbash'); franchise('Spyro', 'spyro'); franchise('Kingdom Hearts', 'kingdomhearts');
franchise('Persona', 'persona'); franchise('Pac-Man', 'pacman'); franchise('Tetris', 'tetris'); franchise('Grand Theft Auto', 'grandtheftauto');
franchise('God of War', 'godofwar'); franchise('Tony Hawk', 'tonyhawk'); franchise('Gran Turismo', 'granturismo'); franchise('Silent Hill', 'silenthill');
franchise('Ratchet & Clank', 'ratchet'); franchise('Earthbound / Mother', 'earthbound', 'mother3'); franchise('Harvest Moon', 'harvestmoon');
franchise('Contra', 'contra'); franchise('Mario Kart', 'mariokart');

function normalize(value) {
  const clean = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean.startsWith('the') && clean.length > 6 ? clean.slice(3) : clean;
}

function franchiseOf(a, b) {
  const name = normalize(`${a} ${b}`);
  if (name.includes('mariokart')) return 'Mario';
  for (const entry of franchises) {
    for (const key of entry.keys) if (name.includes(key)) return entry.name === 'Mario Kart' ? 'Mario' : entry.name;
  }
  return 'Other';
}

function hintSystem(filePath) {
  const segments = filePath.split('\\');
  for (let index = segments.length - 2; index >= 0; index--) {
    const key = normalize(segments[index]);
    if (key && hints.has(key)) return hints.get(key);
  }
  return '';
}

function clean(value) {
  if (!value) return '';
  let text = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code >= 32 && code < 127) text += char;
  }
  return text.replace(/\s+/g, ' ').trim();
}

async function readAt(handle, offset, length) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, offset);
  return bytesRead === length ? buffer : null;
}

function ascii(buffer, offset, length) {
  if (!buffer) return '';
  let text = '';
  for (let index = offset; index < offset + length && index < buffer.length; index++) {
    const code = buffer[index];
    text += code >= 32 && code < 127 ? String.fromCharCode(code) : ' ';
  }
  return text.replace(/\s+/g, ' ').trim();
}

async function headerTitle(system, filePath) {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const size = (await handle.stat()).size;
    if (system === 'gba') return ascii(await readAt(handle, 0xA0, 12), 0, 12);
    if (system === 'gb' || system === 'gbc') return ascii(await readAt(handle, 0x134, 15), 0, 15);
    if (system === 'nds') return ascii(await readAt(handle, 0, 12), 0, 12);
    if (system === 'n64') {
      const buffer = await readAt(handle, 0, 0x40);
      if (!buffer) return '';
      if (buffer[0] === 0x37) {
        for (let index = 0; index + 1 < buffer.length; index += 2) {
          const temp = buffer[index]; buffer[index] = buffer[index + 1]; buffer[index + 1] = temp;
        }
      } else if (buffer[0] === 0x40) {
        for (let index = 0; index + 3 < buffer.length; index += 4) buffer.reverse(index, index + 4);
      } else if (buffer[0] !== 0x80) return '';
      return ascii(buffer, 0x20, 20);
    }
    if (system === 'snes') {
      const candidates = [0x7FC0, 0xFFC0, 0x7FC0 + 512, 0xFFC0 + 512];
      for (const candidate of candidates) {
        if (candidate + 32 > size) continue;
        const buffer = await readAt(handle, candidate, 32);
        if (!buffer) continue;
        const complement = buffer[0x1C] | (buffer[0x1D] << 8);
        const checksum = buffer[0x1E] | (buffer[0x1F] << 8);
        if ((complement ^ checksum) === 0xFFFF) return ascii(buffer, 0, 21);
      }
      return '';
    }
    if (system === 'genesis') {
      const header = await readAt(handle, 0x100, 0x80);
      if (!header) return '';
      const magic = ascii(header, 0, 4);
      const magicSpace = ascii(header, 0, 5);
      if (magic !== 'SEGA' && magicSpace !== 'SEGA ') return '';
      return ascii(await readAt(handle, 0x150, 48), 0, 48);
    }
    if (system === 'gc' || system === 'wii') {
      const buffer = await readAt(handle, 0, 0x60);
      return buffer ? ascii(buffer, 0x20, 64) : '';
    }
  } catch { } finally {
    if (handle) await handle.close().catch(() => { });
  }
  return '';
}

async function isoSystem(filePath) {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const buffer = await readAt(handle, 0, 0x20);
    if (!buffer) return '';
    if (buffer[0x18] === 0x5D && buffer[0x19] === 0x1C && buffer[0x1A] === 0x9E && buffer[0x1B] === 0xA3) return 'wii';
    if (buffer[0x1C] === 0xC2 && buffer[0x1D] === 0x33 && buffer[0x1E] === 0x9F && buffer[0x1F] === 0x3D) return 'gc';
  } catch { } finally {
    if (handle) await handle.close().catch(() => { });
  }
  return '';
}

// Minimal ZIP central-directory reader so zipped ROMs can be identified by their contents.
async function zipSystem(filePath) {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const size = (await handle.stat()).size;
    const tailSize = Math.min(size, 66 * 1024);
    const tail = Buffer.alloc(tailSize);
    await handle.read(tail, 0, tailSize, size - tailSize);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4B, 0x05, 0x06]));
    if (eocd < 0) return '';
    const count = tail.readUInt16LE(eocd + 10);
    const directoryOffset = tail.readUInt32LE(eocd + 16);
    const absolute = size - tailSize + eocd;
    if (directoryOffset >= absolute) return '';
    const directoryLength = absolute - directoryOffset;
    const directory = Buffer.alloc(directoryLength);
    await handle.read(directory, 0, directoryLength, directoryOffset);
    let offset = 0;
    for (let index = 0; index < count && offset + 46 <= directory.length; index++) {
      if (directory.readUInt32LE(offset) !== 0x02014B50) break;
      const nameLength = directory.readUInt16LE(offset + 28);
      const extraLength = directory.readUInt16LE(offset + 30);
      const commentLength = directory.readUInt16LE(offset + 32);
      const name = directory.toString('utf8', offset + 46, offset + 46 + nameLength);
      const system = extMap.get(path.extname(name).toLowerCase());
      if (system) return system;
      offset += 46 + nameLength + extraLength + commentLength;
    }
  } catch { } finally {
    if (handle) await handle.close().catch(() => { });
  }
  return '';
}

function stripTags(name) {
  const text = name.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '').replace(/_/g, ' ').trim();
  return text.length === 0 ? name : text;
}

async function autoRoots(drives, paths, customFolders) {
  const roots = [];
  const names = ['ROMs', 'Roms', 'roms', 'Emulation\\roms', 'Emulation\\ROMs', 'Emulation\\Roms', 'Games\\ROMs', 'Games\\Roms', 'Emulators\\ROMs', 'Emulators\\Roms', 'Retro', 'Retro Games'];
  for (const drive of drives) {
    for (const name of names) {
      const target = path.join(drive, name);
      try { if ((await fs.stat(target)).isDirectory() && !roots.includes(target)) roots.push(target); } catch { }
    }
  }
  const documents = path.join(paths.documents || '', 'ROMs');
  try { if ((await fs.stat(documents)).isDirectory()) roots.push(documents); } catch { }
  for (const folder of customFolders) {
    try { if ((await fs.stat(folder)).isDirectory() && !roots.includes(folder)) roots.push(folder); } catch { }
  }
  return roots;
}

async function scanRoms(options = {}) {
  const drives = (options.drives || []).filter(Boolean);
  const paths = { ...defaultPaths(), ...(options.paths || {}) };
  const roots = await autoRoots(drives, paths, options.customFolders || []);
  const list = [];
  const seen = new Set();
  for (const root of roots) await scanDir(root, 0, list, seen);
  list.sort((a, b) => a.system.name.localeCompare(b.system.name, undefined, { sensitivity: 'base' })
    || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  return list;
}

async function scanDir(directory, depth, list, seen) {
  let files = [];
  try { files = await fs.readdir(directory); } catch { files = []; }
  files = files.map((name) => path.join(directory, name));
  const cueBases = new Set();
  for (const file of files) {
    if (path.extname(file).toLowerCase() === '.cue') cueBases.add(path.basename(file, path.extname(file)).toLowerCase());
  }

  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    let systemId = extMap.get(extension) || '';
    if (!systemId) {
      if (extension === '.iso' || extension === '.gcm') systemId = await isoSystem(file);
      if (!systemId && ['.iso', '.cue', '.chd', '.img', '.mdf', '.ecm', '.zip', '.7z', '.rar', '.bin', '.rvz'].includes(extension)) {
        if (extension === '.bin' && cueBases.has(path.basename(file, path.extname(file)).toLowerCase())) continue;
        if (extension === '.zip') systemId = await zipSystem(file);
        if (!systemId) systemId = hintSystem(file);
        if (!systemId && ['.iso', '.cue', '.chd', '.img', '.mdf'].includes(extension)) systemId = 'disc';
      }
      if (!systemId) continue;
    }
    const key = path.resolve(file).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const system = systems.get(systemId);
    if (!system) continue;

    let stat;
    try { stat = await fs.stat(file); } catch { continue; }
    if (!stat.isFile() || stat.size < 8 * 1024) continue;
    const baseName = path.basename(file, path.extname(file));
    const rom = {
      path: file,
      fileName: path.basename(file),
      title: stripTags(baseName),
      headerTitle: await headerTitle(systemId, file),
      artTitle: baseName,
      franchise: 'Other',
      system,
      size: stat.size,
      parts: [],
      saves: [],
      totalSize: stat.size,
      checked: false,
    };
    rom.franchise = franchiseOf(rom.title, rom.headerTitle);

    const prefix = `${baseName}.`.toLowerCase();
    for (const other of files) {
      if (other === file) continue;
      const otherName = path.basename(other);
      if (!otherName.toLowerCase().startsWith(prefix)) continue;
      const otherExt = path.extname(other).toLowerCase();
      if (saveExt.has(otherExt) || otherExt.startsWith('.ss') || otherExt.startsWith('.state')) {
        rom.saves.push(other);
        try { rom.totalSize += (await fs.stat(other)).size; } catch { }
      }
    }

    if (extension === '.cue') {
      try {
        const text = await fs.readFile(file, 'utf8');
        const pattern = /FILE\s+"([^"]+)"/g;
        let match;
        while ((match = pattern.exec(text)) !== null) {
          const part = path.join(directory, match[1]);
          try {
            if ((await fs.stat(part)).isFile() && !rom.parts.includes(part)) {
              rom.parts.push(part);
              seen.add(path.resolve(part).toLowerCase());
              rom.totalSize += (await fs.stat(part)).size;
            }
          } catch { }
        }
      } catch { }
    }
    list.push(rom);
  }

  if (depth >= 8) return;
  let subs = [];
  try { subs = (await fs.readdir(directory, { withFileTypes: true })).filter((entry) => entry.isDirectory()); } catch { return; }
  for (const entry of subs) await scanDir(path.join(directory, entry.name), depth + 1, list, seen);
}

module.exports = { scanRoms, systems, extMap, franchiseOf, stripTags, headerTitle, zipSystem, normalize };
