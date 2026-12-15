const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  nextOccurrence,
  resolveFrequency,
  isDue,
  itemKey,
  selectDue,
  sanitizeSchedule,
  createScheduleState,
  buildTaskRunCommand,
  createTaskArgs,
  applyScheduledTask,
} = require('../electron/services/scheduler.cjs');

test('nextOccurrence handles daily, weekly, monthly clamp, and interval', () => {
  const base = new Date(2026, 0, 31, 12, 0, 0);
  const daily = nextOccurrence(base, { time: '02:00' }, 'daily');
  assert.equal(daily.getDate(), 1);
  assert.equal(daily.getHours(), 2);

  const weekly = nextOccurrence(new Date(2026, 0, 5, 12, 0, 0), { time: '03:30', dayOfWeek: 1 }, 'weekly');
  assert.equal(weekly.getDay(), 1);
  assert.equal(weekly.getHours(), 3);
  assert.equal(weekly.getMinutes(), 30);
  assert.ok(weekly > new Date(2026, 0, 5, 12, 0, 0));

  const monthly = nextOccurrence(base, { time: '02:00', dayOfMonth: 31 }, 'monthly');
  assert.equal(monthly.getMonth(), 1);
  assert.equal(monthly.getDate(), 28);

  const anchored = new Date(2026, 0, 1, 0, 0, 0);
  const interval = nextOccurrence(new Date(2026, 0, 4, 0, 0, 0), { time: '02:00', createdAt: anchored.toISOString(), intervalDays: 3 }, 'interval');
  assert.equal(interval.getDate(), 4);
  assert.equal(interval.getHours(), 2);

  const biweekly = nextOccurrence(new Date(2026, 0, 10, 12, 0, 0), { time: '02:00', createdAt: anchored.toISOString() }, 'biweekly');
  assert.equal(biweekly.getDate(), 15);
});

test('resolveFrequency inherits from category and default, and respects off', () => {
  const schedule = {
    enabled: true,
    frequency: 'monthly',
    categories: { games: 'weekly', emulators: 'inherit', roms: 'off', clips: 'inherit' },
    overrides: { 'game:a': 'daily', 'game:b': 'off' },
  };
  assert.equal(resolveFrequency(schedule, 'games', 'game:a'), 'daily');
  assert.equal(resolveFrequency(schedule, 'games', 'game:b'), null);
  assert.equal(resolveFrequency(schedule, 'games', 'game:c'), 'weekly');
  assert.equal(resolveFrequency(schedule, 'emulators', 'emu:x'), 'monthly');
  assert.equal(resolveFrequency(schedule, 'roms', 'rom:NES'), null);
  assert.equal(resolveFrequency(schedule, 'clips', 'clip:x'), 'monthly');
});

test('selectDue picks only due items and honors per-item overrides', () => {
  const now = new Date(2026, 5, 15, 12, 0, 0);
  const library = {
    games: [
      { name: 'Game A', provider: 'Steam', installPath: 'C:\\GameA' },
      { name: 'Game B', provider: 'Epic', installPath: 'C:\\GameB' },
    ],
    emulators: [{ name: 'mGBA', programDir: 'C:\\mGBA', comps: [] }],
    roms: [{ system: { name: 'GBA' }, path: 'a.gba' }],
    clips: [{ name: 'Clips', folder: 'C:\\Clips' }],
  };
  const schedule = {
    enabled: true,
    frequency: 'daily',
    intervalDays: 7,
    dayOfWeek: 0,
    dayOfMonth: 1,
    time: '02:00',
    createdAt: new Date(2026, 5, 1, 0, 0, 0).toISOString(),
    categories: { games: 'inherit', emulators: 'inherit', roms: 'inherit', clips: 'off' },
    overrides: { [itemKey('games', library.games[0])]: 'off' },
  };
  const due = selectDue(library, schedule, { lastRun: { [itemKey('games', library.games[1])]: now.toISOString() } }, now);
  assert.deepEqual(due.games.map((game) => game.name), []);
  assert.equal(due.emulators.length, 1);
  assert.equal(due.roms.length, 1);
  assert.equal(due.clips.length, 0);
  // Game A is turned off; Game B already ran today; emulator + 1 ROM system are due.
  assert.equal(due.due, 2);
});

test('sanitizeSchedule validates values and strips inherit overrides', () => {
  const result = sanitizeSchedule({
    enabled: true,
    frequency: 'yearly',
    intervalDays: 999,
    dayOfWeek: 99,
    dayOfMonth: 0,
    time: 'bad',
    runWhenClosed: true,
    categories: { games: 'weekly', emulators: 'nonsense' },
    overrides: { 'game:a': 'daily', 'game:b': 'inherit', 'game:c': 'bogus' },
  }, {});
  assert.equal(result.enabled, true);
  assert.equal(result.frequency, 'monthly');
  assert.equal(result.intervalDays, 365);
  assert.equal(result.dayOfWeek, 6);
  assert.equal(result.dayOfMonth, 1);
  assert.equal(result.time, '02:00');
  assert.equal(result.runWhenClosed, true);
  assert.equal(result.categories.games, 'weekly');
  assert.equal(result.categories.emulators, 'inherit');
  assert.deepEqual(result.overrides, { 'game:a': 'daily' });
});

test('sanitizeSchedule keeps previous values for partial updates', () => {
  const previous = sanitizeSchedule({ enabled: true, frequency: 'weekly', dayOfWeek: 3, runWhenClosed: true, createdAt: 'x' }, {});
  const next = sanitizeSchedule({ frequency: 'daily' }, previous);
  assert.equal(next.enabled, true);
  assert.equal(next.runWhenClosed, true);
  assert.equal(next.dayOfWeek, 3);
  assert.equal(next.frequency, 'daily');
});

test('schedule state persists last-run markers', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-schedule-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const state = createScheduleState(temp);
  const loaded = await state.load();
  assert.deepEqual(loaded.lastRun, {});
  await state.save({ lastRun: { 'game:a': '2026-01-01T00:00:00.000Z' }, lastScheduleRun: '2026-01-01T00:00:00.000Z' });
  const reloaded = await createScheduleState(temp).load();
  assert.equal(reloaded.lastRun['game:a'], '2026-01-01T00:00:00.000Z');
  assert.equal(reloaded.lastScheduleRun, '2026-01-01T00:00:00.000Z');
});

test('task scheduler command and args quote the executable and pass scheduled flag', () => {
  const command = buildTaskRunCommand('C:\\Program Files\\Husk\\Husk.exe', []);
  assert.match(command, /^"C:\\Program Files\\Husk\\Husk\.exe" --scheduled-backup$/);
  const args = createTaskArgs('C:\\Husk\\Husk.exe', [], '03:15');
  assert.ok(args.includes('/Create'));
  assert.ok(args.includes('/SC'));
  assert.ok(args.includes('DAILY'));
  assert.equal(args[args.indexOf('/ST') + 1], '03:15');
  assert.ok(args.includes('"C:\\Husk\\Husk.exe" --scheduled-backup'));
});

test('applyScheduledTask reports success and failure from schtasks', async () => {
  const calls = [];
  const run = async (file, args) => { calls.push({ file, args }); return { ok: true, error: '' }; };
  const created = await applyScheduledTask({ enabled: true, exe: 'C:\\Husk\\Husk.exe', time: '02:00', run });
  assert.equal(created.ok, true);
  assert.equal(calls[0].file, 'schtasks.exe');
  assert.ok(calls[0].args.includes('/Create'));

  const failed = await applyScheduledTask({ enabled: true, exe: 'C:\\Husk\\Husk.exe', run: async () => ({ ok: false, error: 'Access denied' }) });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /Access denied/);

  const removed = await applyScheduledTask({ enabled: false, run: async () => ({ ok: false, error: 'not found' }) });
  assert.equal(removed.ok, true);
});

test('isDue uses last run or schedule creation anchor', () => {
  const schedule = { enabled: true, frequency: 'daily', time: '02:00', createdAt: new Date(2026, 0, 1, 0, 0, 0).toISOString() };
  assert.equal(isDue('', schedule, 'games', 'game:a', new Date(2026, 0, 1, 10, 0, 0)), true);
  assert.equal(isDue('', schedule, 'games', 'game:a', new Date(2026, 0, 1, 1, 0, 0)), false);
  assert.equal(isDue('', { ...schedule, enabled: false }, 'games', 'game:a', new Date(2026, 0, 2, 10, 0, 0)), false);
});
