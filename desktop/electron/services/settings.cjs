const fs = require('node:fs/promises');
const path = require('node:path');

function emptySettings() {
  return { destination: '', lastBackup: '', lastInfo: '', gridKey: '', folders: { games: [], emulators: [], roms: [], clips: [] } };
}

function parseLegacy(text) {
  const settings = emptySettings();
  const fields = { custom: 'games', emu: 'emulators', rom: 'roms', clip: 'clips' };
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('dest=')) settings.destination = line.slice(5);
    else if (line.startsWith('lastbackup=')) settings.lastBackup = line.slice(11);
    else if (line.startsWith('lastinfo=')) settings.lastInfo = line.slice(9);
    else if (line.startsWith('gridkey=')) settings.gridKey = line.slice(8);
    else {
      const at = line.indexOf('=');
      if (at < 0) continue;
      const kind = fields[line.slice(0, at)];
      const value = line.slice(at + 1);
      if (kind && value && !settings.folders[kind].includes(value)) settings.folders[kind].push(value);
    }
  }
  return settings;
}

function createSettingsStore(userData, appData) {
  const file = path.join(userData, 'settings.json');
  const legacyFile = path.join(appData, 'GameVault', 'settings.txt');

  return {
    async load() {
      await fs.mkdir(userData, { recursive: true });
      let parsed;
      try { parsed = JSON.parse(await fs.readFile(file, 'utf8')); }
      catch {
        try {
          const oldSettingsFile = path.join(userData, 'settings.txt');
          let legacyText;
          try { legacyText = await fs.readFile(oldSettingsFile, 'utf8'); }
          catch { legacyText = await fs.readFile(legacyFile, 'utf8'); }
          const migrated = parseLegacy(legacyText);
          await this.save(migrated);
          return migrated;
        } catch { return emptySettings(); }
      }
      const defaults = emptySettings();
      return { ...defaults, ...parsed, folders: { ...defaults.folders, ...(parsed.folders || {}) } };
    },
    async save(settings) {
      await fs.mkdir(userData, { recursive: true });
      const temp = file + '.tmp';
      await fs.writeFile(temp, JSON.stringify(settings, null, 2), 'utf8');
      await fs.rename(temp, file);
      return settings;
    },
  };
}

module.exports = { createSettingsStore, emptySettings, parseLegacy };
