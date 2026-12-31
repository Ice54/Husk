const fs = require('node:fs/promises');
const path = require('node:path');
const { defaultRetention, sanitizeRetention } = require('./retention.cjs');
const { HUSK_THEMES, isHuskTheme, readSuiteTheme } = require('./suite-theme.cjs');

const THEME_SOURCES = ['default', 'user', 'suite'];

function defaultPreferences() {
  return {
    theme: 'dark',
    themeSource: 'default',
    startupPage: 'home',
    lastPage: 'home',
    backupIncludeGame: true,
    backupIncludeSaves: true,
    backupDeepVerify: false,
    restoreSafety: true,
    confirmRestore: true,
    autoCheckUpdates: true,
  };
}

function defaultSchedule() {
  return {
    enabled: false,
    frequency: 'monthly',
    intervalDays: 30,
    dayOfWeek: 1,
    dayOfMonth: 1,
    time: '02:00',
    runWhenClosed: false,
    createdAt: '',
    categories: { games: 'inherit', emulators: 'inherit', roms: 'inherit', clips: 'inherit' },
    overrides: {},
  };
}

function emptySettings() {
  return {
    destination: '',
    lastBackup: '',
    lastInfo: '',
    gridKey: '',
    folders: { games: [], emulators: [], roms: [], clips: [] },
    preferences: defaultPreferences(),
    schedule: defaultSchedule(),
    retention: defaultRetention(),
  };
}

const LEGACY_PAGES = { clips: 'library', backup: 'backups', restore: 'backups' };
function normalizePage(value, fallback) {
  const pages = ['home', 'library', 'backups', 'activity', 'settings'];
  if (pages.includes(value)) return value;
  if (LEGACY_PAGES[value]) return LEGACY_PAGES[value];
  return fallback;
}

function normalizeSettings(parsed) {
  const defaults = emptySettings();
  const source = parsed && typeof parsed === 'object' ? parsed : {};
  const folders = source.folders && typeof source.folders === 'object' ? source.folders : {};
  const sourcePrefs = source.preferences && typeof source.preferences === 'object' ? source.preferences : {};
  const startupPage = sourcePrefs.startupPage === 'remember' ? 'remember' : normalizePage(sourcePrefs.startupPage, defaults.preferences.startupPage);
  const lastPage = normalizePage(sourcePrefs.lastPage, defaults.preferences.lastPage);
  const theme = isHuskTheme(sourcePrefs.theme) ? sourcePrefs.theme : defaults.preferences.theme;
  const themeSource = THEME_SOURCES.includes(sourcePrefs.themeSource) ? sourcePrefs.themeSource : defaults.preferences.themeSource;
  return {
    ...defaults,
    ...source,
    folders: {
      games: Array.isArray(folders.games) ? folders.games : defaults.folders.games,
      emulators: Array.isArray(folders.emulators) ? folders.emulators : defaults.folders.emulators,
      roms: Array.isArray(folders.roms) ? folders.roms : defaults.folders.roms,
      clips: Array.isArray(folders.clips) ? folders.clips : defaults.folders.clips,
    },
    preferences: {
      ...defaults.preferences,
      ...sourcePrefs,
      theme,
      themeSource,
      startupPage,
      lastPage,
    },
    schedule: {
      ...defaults.schedule,
      ...(source.schedule && typeof source.schedule === 'object' ? source.schedule : {}),
      categories: {
        ...defaults.schedule.categories,
        ...(source.schedule && source.schedule.categories && typeof source.schedule.categories === 'object' ? source.schedule.categories : {}),
      },
      overrides: source.schedule && source.schedule.overrides && typeof source.schedule.overrides === 'object' && !Array.isArray(source.schedule.overrides)
        ? source.schedule.overrides
        : {},
    },
    retention: sanitizeRetention(source.retention, defaults.retention),
  };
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
          // Existing users keep the look they already had; the suite installer
          // only chooses the initial theme for a fresh profile.
          migrated.preferences.themeSource = 'user';
          await this.save(migrated);
          return migrated;
        } catch {
          const fresh = emptySettings();
          const suite = await readSuiteTheme(appData);
          if (suite && isHuskTheme(suite.theme)) {
            fresh.preferences.theme = suite.theme;
            fresh.preferences.themeSource = 'suite';
          }
          return fresh;
        }
      }
      const settings = normalizeSettings(parsed);
      const storedPrefs = parsed && parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : null;
      if (storedPrefs && typeof storedPrefs.themeSource !== 'string') {
        // Pre-theme settings belong to an existing user; never overwrite them
        // with a suite theme selected later by the installer.
        settings.preferences.themeSource = 'user';
      }
      if (settings.preferences.themeSource === 'suite') {
        const suite = await readSuiteTheme(appData);
        if (suite && isHuskTheme(suite.theme)) settings.preferences.theme = suite.theme;
      }
      return settings;
    },
    async save(settings) {
      await fs.mkdir(userData, { recursive: true });
      const normalized = normalizeSettings(settings);
      const temp = file + '.tmp';
      await fs.writeFile(temp, JSON.stringify(normalized, null, 2), 'utf8');
      await fs.rename(temp, file);
      return normalized;
    },
  };
}

module.exports = { createSettingsStore, emptySettings, parseLegacy, normalizeSettings, defaultPreferences, defaultSchedule, defaultRetention, HUSK_THEMES };
