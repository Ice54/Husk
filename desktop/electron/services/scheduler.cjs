const fs = require('node:fs/promises');
const path = require('node:path');

const FREQUENCIES = ['daily', 'weekly', 'biweekly', 'monthly', 'interval'];
const CHOICES = ['inherit', 'off', ...FREQUENCIES];
const TASK_NAME = 'Husk Scheduled Backup';
const DAY_MS = 24 * 60 * 60 * 1000;

function parseTime(value) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  if (!match) return { hours: 2, minutes: 0 };
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

function withTime(date, time) {
  const { hours, minutes } = parseTime(time);
  const result = new Date(date.getTime());
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

// Returns the next scheduled occurrence strictly after `afterDate` for a
// frequency. `schedule.createdAt` anchors biweekly/interval schedules.
function nextOccurrence(afterDate, schedule, frequencyOverride) {
  const frequency = frequencyOverride || (schedule && schedule.frequency) || 'monthly';
  const base = afterDate instanceof Date && !Number.isNaN(afterDate.getTime()) ? afterDate : new Date();
  const time = schedule && schedule.time ? schedule.time : '02:00';
  const anchor = schedule && schedule.createdAt ? new Date(schedule.createdAt) : base;

  if (frequency === 'daily') {
    let candidate = withTime(base, time);
    if (candidate.getTime() <= base.getTime()) candidate = new Date(candidate.getTime() + DAY_MS);
    return candidate;
  }

  if (frequency === 'weekly') {
    const targetDow = Math.min(6, Math.max(0, Number(schedule && schedule.dayOfWeek) || 0));
    let candidate = withTime(base, time);
    const diff = (targetDow - candidate.getDay() + 7) % 7;
    candidate = new Date(candidate.getTime() + diff * DAY_MS);
    if (candidate.getTime() <= base.getTime()) candidate = new Date(candidate.getTime() + 7 * DAY_MS);
    return candidate;
  }

  if (frequency === 'biweekly') {
    let candidate = withTime(anchor.getTime() <= base.getTime() ? anchor : base, time);
    // First candidate is anchored to the schedule creation date.
    if (candidate.getTime() > base.getTime()) return candidate;
    const elapsed = base.getTime() - candidate.getTime();
    const periods = Math.floor(elapsed / (14 * DAY_MS)) + 1;
    return new Date(candidate.getTime() + periods * 14 * DAY_MS);
  }

  if (frequency === 'monthly') {
    const wantedDay = Math.min(31, Math.max(1, Number(schedule && schedule.dayOfMonth) || 1));
    let year = base.getFullYear();
    let month = base.getMonth();
    for (let guard = 0; guard < 24; guard++) {
      const day = Math.min(wantedDay, daysInMonth(year, month));
      const candidate = new Date(year, month, day, parseTime(time).hours, parseTime(time).minutes, 0, 0);
      if (candidate.getTime() > base.getTime()) return candidate;
      month++;
      if (month > 11) { month = 0; year++; }
    }
    return new Date(base.getTime() + 30 * DAY_MS);
  }

  // custom interval in days, anchored at schedule creation time
  const days = Math.min(365, Math.max(1, Number(schedule && schedule.intervalDays) || 30));
  let candidate = withTime(anchor, time);
  if (candidate.getTime() > base.getTime()) return candidate;
  const elapsed = base.getTime() - candidate.getTime();
  const periods = Math.floor(elapsed / (days * DAY_MS)) + 1;
  return new Date(candidate.getTime() + periods * days * DAY_MS);
}

function resolveFrequency(schedule, kind, itemKey) {
  const overrides = schedule && schedule.overrides && typeof schedule.overrides === 'object' ? schedule.overrides : {};
  const categories = schedule && schedule.categories && typeof schedule.categories === 'object' ? schedule.categories : {};
  const pick = (value) => (CHOICES.includes(value) ? value : 'inherit');
  let choice = pick(overrides[itemKey]);
  if (choice === 'inherit') choice = pick(categories[kind]);
  if (choice === 'inherit') choice = pick(schedule && schedule.frequency);
  if (choice === 'off') return null;
  return CHOICES.includes(choice) && choice !== 'inherit' ? choice : 'monthly';
}

function isDue(lastRunAt, schedule, kind, itemKey, now = new Date()) {
  if (!schedule || !schedule.enabled) return false;
  const frequency = resolveFrequency(schedule, kind, itemKey);
  if (!frequency) return false;
  const baseValue = lastRunAt || schedule.createdAt;
  const base = baseValue ? new Date(baseValue) : now;
  if (Number.isNaN(base.getTime())) return false;
  return nextOccurrence(base, schedule, frequency).getTime() <= now.getTime();
}

function itemKey(kind, item) {
  if (kind === 'games') return `game:${item.installPath || item.name || ''}`;
  if (kind === 'emulators') return `emulator:${item.name || ''}|${item.programDir || ''}`;
  if (kind === 'roms') return `rom:${item.system && item.system.name ? item.system.name : 'Other'}`;
  if (kind === 'clips') return `clip:${item.folder || item.name || ''}`;
  return kind;
}

function libraryItems(result) {
  const items = [];
  for (const game of (result && result.games) || []) {
    items.push({ kind: 'games', key: itemKey('games', game), name: game.name || 'Game', detail: game.provider || '' });
  }
  for (const emulator of (result && result.emulators) || []) {
    items.push({ kind: 'emulators', key: itemKey('emulators', emulator), name: emulator.name || 'Emulator', detail: emulator.programDir || '' });
  }
  const systems = new Map();
  for (const rom of (result && result.roms) || []) {
    const system = rom.system && rom.system.name ? rom.system.name : 'Other';
    if (!systems.has(system)) systems.set(system, 0);
    systems.set(system, systems.get(system) + 1);
  }
  for (const [system, count] of systems) {
    items.push({ kind: 'roms', key: `rom:${system}`, name: system, detail: `${count} ROM(s)` });
  }
  for (const clip of (result && result.clips) || []) {
    items.push({ kind: 'clips', key: itemKey('clips', clip), name: clip.name || 'Clips', detail: clip.folder || '' });
  }
  return items;
}

function selectDue(result, schedule, state, now = new Date()) {
  const lastRun = (state && state.lastRun) || {};
  const selected = { games: [], emulators: [], roms: [], clips: [] };
  const dueKeys = [];
  let due = 0;

  for (const game of (result && result.games) || []) {
    const key = itemKey('games', game);
    if (isDue(lastRun[key], schedule, 'games', key, now)) { selected.games.push(game); dueKeys.push(key); due++; }
  }
  for (const emulator of (result && result.emulators) || []) {
    const key = itemKey('emulators', emulator);
    if (isDue(lastRun[key], schedule, 'emulators', key, now)) { selected.emulators.push(emulator); dueKeys.push(key); due++; }
  }
  const romGroups = new Map();
  for (const rom of (result && result.roms) || []) {
    const system = rom.system && rom.system.name ? rom.system.name : 'Other';
    const key = `rom:${system}`;
    if (!romGroups.has(key)) romGroups.set(key, []);
    romGroups.get(key).push(rom);
  }
  for (const [key, list] of romGroups) {
    if (isDue(lastRun[key], schedule, 'roms', key, now)) {
      selected.roms.push(...list);
      dueKeys.push(key);
      due++;
    }
  }
  for (const clip of (result && result.clips) || []) {
    const key = itemKey('clips', clip);
    if (isDue(lastRun[key], schedule, 'clips', key, now)) { selected.clips.push(clip); dueKeys.push(key); due++; }
  }
  return { ...selected, dueKeys, due };
}

function sanitizeSchedule(value, previous) {
  const prev = previous && typeof previous === 'object' ? previous : {};
  const input = value && typeof value === 'object' ? value : {};
  const frequency = FREQUENCIES.includes(input.frequency) ? input.frequency : (FREQUENCIES.includes(prev.frequency) ? prev.frequency : 'monthly');
  const categories = {};
  for (const kind of ['games', 'emulators', 'roms', 'clips']) {
    const raw = input.categories && typeof input.categories === 'object' ? input.categories[kind] : undefined;
    const fallback = prev.categories && CHOICES.includes(prev.categories[kind]) ? prev.categories[kind] : 'inherit';
    categories[kind] = CHOICES.includes(raw) ? raw : fallback;
  }
  const overrides = {};
  const rawOverrides = input.overrides && typeof input.overrides === 'object' && !Array.isArray(input.overrides) ? input.overrides : prev.overrides;
  if (rawOverrides && typeof rawOverrides === 'object' && !Array.isArray(rawOverrides)) {
    for (const [key, raw] of Object.entries(rawOverrides).slice(0, 1000)) {
      if (typeof key !== 'string' || !key || key.length > 600) continue;
      if (!CHOICES.includes(raw) || raw === 'inherit') continue;
      overrides[key] = raw;
    }
  }
  const timeMatch = /^([01]?\d|2[0-3]):([0-5]\d)$/.test(String(input.time || ''));
  const time = timeMatch ? String(input.time).padStart(5, '0') : (prev.time || '02:00');
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : prev.enabled === true,
    frequency,
    intervalDays: Math.min(365, Math.max(1, Number(input.intervalDays) || Number(prev.intervalDays) || 30)),
    dayOfWeek: Math.min(6, Math.max(0, Number.isFinite(Number(input.dayOfWeek)) ? Number(input.dayOfWeek) : (Number(prev.dayOfWeek) || 0))),
    dayOfMonth: Math.min(31, Math.max(1, Number.isFinite(Number(input.dayOfMonth)) ? Number(input.dayOfMonth) : (Number(prev.dayOfMonth) || 1))),
    time,
    runWhenClosed: typeof input.runWhenClosed === 'boolean' ? input.runWhenClosed : prev.runWhenClosed === true,
    createdAt: input.createdAt || prev.createdAt || '',
    categories,
    overrides,
  };
}

function createScheduleState(directory) {
  const file = path.join(directory, 'schedule-state.json');
  let cache = null;
  async function load() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      cache = {
        version: 1,
        lastRun: parsed && parsed.lastRun && typeof parsed.lastRun === 'object' ? parsed.lastRun : {},
        lastScheduleRun: parsed && parsed.lastScheduleRun ? String(parsed.lastScheduleRun) : '',
      };
    } catch {
      cache = { version: 1, lastRun: {}, lastScheduleRun: '' };
    }
    return cache;
  }
  return {
    file,
    load,
    async save(state) {
      cache = {
        version: 1,
        lastRun: state && state.lastRun && typeof state.lastRun === 'object' ? state.lastRun : {},
        lastScheduleRun: state && state.lastScheduleRun ? String(state.lastScheduleRun) : '',
      };
      await fs.mkdir(directory, { recursive: true });
      const temp = `${file}.tmp`;
      await fs.writeFile(temp, JSON.stringify(cache, null, 2), 'utf8');
      await fs.rename(temp, file);
      return cache;
    },
  };
}

function buildTaskRunCommand(exe, args = []) {
  const quoteWindows = (value) => `"${String(value).replace(/"/g, '\\"')}"`;
  const parts = [quoteWindows(exe), ...args.map(quoteWindows), '--scheduled-backup'];
  return parts.join(' ');
}

function createTaskArgs(exe, args = [], time = '02:00') {
  return ['/Create', '/TN', TASK_NAME, '/TR', buildTaskRunCommand(exe, args), '/SC', 'DAILY', '/ST', time, '/F'];
}

function deleteTaskArgs() {
  return ['/Delete', '/TN', TASK_NAME, '/F'];
}

function defaultRun(file, args) {
  return new Promise((resolve) => {
    const { execFile } = require('node:child_process');
    execFile(file, args, { windowsHide: true, timeout: 30000 }, (error, _stdout, stderr) => {
      resolve({ ok: !error, error: error ? String(stderr || error.message || error).trim() : '' });
    });
  });
}

async function applyScheduledTask({ enabled, exe, args = [], time = '02:00', run = defaultRun }) {
  if (process.platform !== 'win32') return { ok: false, skipped: true, error: 'Windows Task Scheduler is only available on Windows.' };
  if (enabled) {
    const result = await run('schtasks.exe', createTaskArgs(exe, args, time));
    return { ok: !!result.ok, error: result.ok ? '' : (result.error || 'Could not create the scheduled task.') };
  }
  const result = await run('schtasks.exe', deleteTaskArgs());
  // Deleting a task that does not exist is not worth surfacing as an error.
  return { ok: true, error: result.ok ? '' : (result.error || '') };
}

module.exports = {
  FREQUENCIES,
  CHOICES,
  TASK_NAME,
  nextOccurrence,
  resolveFrequency,
  isDue,
  itemKey,
  libraryItems,
  selectDue,
  sanitizeSchedule,
  createScheduleState,
  buildTaskRunCommand,
  createTaskArgs,
  deleteTaskArgs,
  applyScheduledTask,
};
