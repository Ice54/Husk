export interface LibrarySelection {
  games: Set<string>;
  emulators: Set<string>;
  roms: Set<string>;
  clips: Set<string>;
}

export function emptySelection(): LibrarySelection {
  return { games: new Set(), emulators: new Set(), roms: new Set(), clips: new Set() };
}

export function emulatorKey(emulator: HuskEmulator) {
  return `${emulator.name}|${emulator.programDir}`;
}

export function gameArt(game: HuskGame): HuskArtRequest | null {
  const artId = game.artId || (game.provider === 'Steam' ? game.id : '');
  if (artId && /^[0-9]{1,20}$/.test(artId)) return { type: 'steam', id: artId };
  const name = game.artName || game.name;
  return name ? { type: 'search', name } : null;
}

export function emulatorArt(emulator: HuskEmulator): HuskArtRequest | null {
  return emulator.exe ? { type: 'icon', file: emulator.exe } : null;
}

export function romArt(rom: HuskRom): HuskArtRequest | null {
  return rom.system.libretro ? { type: 'libretro', system: rom.system.libretro, title: rom.artTitle } : null;
}

export function clipArt(group: HuskClipGroup): HuskArtRequest | null {
  if (group.newestFile) return { type: 'thumbnail', file: group.newestFile };
  if (group.name && !group.name.startsWith('Desktop')) return { type: 'search', name: group.name };
  return null;
}

export function romGroupName(rom: HuskRom, mode: 'console' | 'franchise') {
  return mode === 'franchise' ? rom.franchise : rom.system.name;
}

export function toggleSet(current: Set<string>, key: string) {
  const next = new Set(current);
  if (next.has(key)) next.delete(key); else next.add(key);
  return next;
}

export function toggleMany(current: Set<string>, keys: string[], on: boolean) {
  const next = new Set(current);
  for (const key of keys) {
    if (on) next.add(key); else next.delete(key);
  }
  return next;
}
