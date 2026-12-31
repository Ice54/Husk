const fs = require('node:fs/promises');
const path = require('node:path');

// Shared contract written by the PowerTools all-tools installer:
//   %APPDATA%\PowerTools\suite-theme.json
// { "version": 1, "theme": "<suite-theme-id>", "source": "powertools-alltools", "updatedAt": "..." }
const SUITE_THEME_VERSION = 1;
const SUITE_THEME_DIR = 'PowerTools';
const SUITE_THEME_FILE = 'suite-theme.json';

const HUSK_THEMES = ['dark', 'obsidian', 'alabaster'];
const SUITE_THEME_MAP = {
  'husk-amber': 'dark',
  amber: 'dark',
  dark: 'dark',
  'powertools-obsidian': 'obsidian',
  obsidian: 'obsidian',
  'powertools-alabaster': 'alabaster',
  alabaster: 'alabaster',
};

function suiteThemePath(appData) {
  return path.join(String(appData || ''), SUITE_THEME_DIR, SUITE_THEME_FILE);
}

function isHuskTheme(value) {
  return HUSK_THEMES.includes(value);
}

function mapSuiteTheme(value) {
  const key = String(value || '').trim().toLowerCase();
  return SUITE_THEME_MAP[key] || '';
}

async function readSuiteTheme(appData) {
  if (!appData) return null;
  try {
    const raw = JSON.parse(await fs.readFile(suiteThemePath(appData), 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    const theme = mapSuiteTheme(raw.theme);
    if (!theme) return null;
    return {
      theme,
      suiteTheme: String(raw.theme),
      source: typeof raw.source === 'string' ? raw.source : '',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    };
  } catch {
    return null;
  }
}

module.exports = {
  HUSK_THEMES,
  SUITE_THEME_VERSION,
  SUITE_THEME_DIR,
  SUITE_THEME_FILE,
  suiteThemePath,
  isHuskTheme,
  mapSuiteTheme,
  readSuiteTheme,
};
