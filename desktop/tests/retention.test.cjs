const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { backupGames } = require('../electron/services/backup.cjs');
const {
  defaultRetention,
  sanitizeRetention,
  listItemVersions,
  pruneItemVersions,
  setVersionPinned,
  deleteVersion,
  isHistoryVersion,
  HISTORY_DIR,
} = require('../electron/services/retention.cjs');

async function makeFixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-retention-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const saves = path.join(base, 'Saves');
  await fs.mkdir(saves, { recursive: true });
  await fs.writeFile(path.join(saves, 'slot.sav'), 'v1');
  const destination = path.join(base, 'Destination');
  const game = () => ({
    provider: 'Other',
    name: 'Version Game',
    id: 'version-game',
    installPath: path.join(base, 'MissingGame'),
    installFolder: 'Version Game',
    launcherFile: '',
    steamAppsDir: '',
    size: 0,
    saves: [{ folder: saves, source: 'Save folder', selected: true }],
  });
  async function run(value, retention) {
    await fs.writeFile(path.join(saves, 'slot.sav'), value);
    return backupGames({
      destination,
      games: [game()],
      includeGame: false,
      includeSaves: true,
      retention,
    });
  }
  const root = path.join(destination, 'Husk', 'PC Games', 'Other', 'Version Game');
  return { base, saves, destination, root, run };
}

test('retention defaults to keeping the latest 3 versions and allows more or all', () => {
  assert.deepEqual(defaultRetention(), { mode: 'count', keep: 3 });
  assert.deepEqual(sanitizeRetention({}, defaultRetention()), { mode: 'count', keep: 3 });
  assert.deepEqual(sanitizeRetention({ mode: 'count', keep: 7 }, defaultRetention()), { mode: 'count', keep: 7 });
  assert.deepEqual(sanitizeRetention({ mode: 'all' }, defaultRetention()), { mode: 'all', keep: 3 });
  assert.deepEqual(sanitizeRetention({ keep: 0 }, defaultRetention()), { mode: 'count', keep: 3 });
  assert.deepEqual(sanitizeRetention({ keep: 1000 }, defaultRetention()), { mode: 'count', keep: 100 });
});

test('backup keeps dated versions and prunes unpinned older versions after success', async (t) => {
  const fx = await makeFixture(t);
  for (const value of ['v1', 'v2', 'v3', 'v4', 'v5']) {
    const result = await fx.run(value, { mode: 'count', keep: 3 });
    assert.equal(result.ok, 1, JSON.stringify(result));
  }
  const versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 3);
  assert.equal(versions[0].latest, true);
  assert.equal(versions[0].backupDate.startsWith('Backed up'), false);
  // Latest content is v5.
  assert.equal(await fs.readFile(path.join(fx.root, 'saves', '1', 'slot.sav'), 'utf8'), 'v5');
  // Next newest is v4.
  assert.equal(await fs.readFile(path.join(versions[1].directory, 'saves', '1', 'slot.sav'), 'utf8'), 'v4');
});

test('retention can keep more than 3, keep only latest, keep all, and protect pinned versions', async (t) => {
  const fx = await makeFixture(t);
  for (const value of ['v1', 'v2', 'v3', 'v4', 'v5']) await fx.run(value, { mode: 'all' });
  let versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 5);
  assert.equal(versions[0].latest, true);

  // Pin the oldest version, then prune to latest only: pinned stays.
  const oldest = versions[versions.length - 1];
  assert.equal(isHistoryVersion(fx.root, oldest.directory), true);
  await setVersionPinned(oldest.directory, true);
  const pruned = await pruneItemVersions(fx.root, { mode: 'count', keep: 1 });
  assert.equal(pruned.errors.length, 0);
  versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 2);
  assert.ok(versions.some((version) => version.directory === oldest.directory && version.pinned));
  assert.equal(versions[0].latest, true);

  // Keep 5 again creates additional versions without deleting the pinned one.
  for (const value of ['v6', 'v7']) await fx.run(value, { mode: 'count', keep: 5 });
  versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 4); // latest + pinned oldest + 2 recent
  assert.ok(versions.some((version) => version.pinned && version.directory === oldest.directory));

  // Keep all stops pruning.
  for (const value of ['v8', 'v9']) await fx.run(value, { mode: 'all' });
  versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 6);
});

test('a failed backup does not prune older versions', async (t) => {
  const fx = await makeFixture(t);
  for (const value of ['v1', 'v2', 'v3']) await fx.run(value, { mode: 'all' });
  const before = await listItemVersions(fx.root);
  assert.equal(before.length, 3);

  const failed = await backupGames({
    destination: fx.destination,
    games: [{
      provider: 'Other', name: 'Version Game', id: 'version-game', installPath: path.join(fx.base, 'MissingGame'),
      installFolder: 'Version Game', launcherFile: '', steamAppsDir: '', size: 0, saves: [],
    }],
    includeGame: true,
    includeSaves: false,
    retention: { mode: 'count', keep: 1 },
  });
  assert.equal(failed.ok, 0);
  assert.equal(failed.problems.length, 1);
  // New incomplete version exists, but the successful history beyond keep=1 was not pruned.
  const after = await listItemVersions(fx.root);
  const history = after.filter((version) => !version.latest);
  assert.ok(history.length >= 3);
});

test('only older history versions can be deleted directly', async (t) => {
  const fx = await makeFixture(t);
  await fx.run('v1', { mode: 'all' });
  await fx.run('v2', { mode: 'all' });
  const versions = await listItemVersions(fx.root);
  const latest = versions.find((version) => version.latest);
  const history = versions.find((version) => !version.latest);
  await assert.rejects(() => deleteVersion(fx.root, latest.directory), /Only older saved versions/);
  assert.equal(await deleteVersion(fx.root, history.directory), true);
  assert.equal((await listItemVersions(fx.root)).length, 1);
  assert.equal(path.basename(path.dirname(path.join(fx.root, HISTORY_DIR))), 'Version Game');
});
