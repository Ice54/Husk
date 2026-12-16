const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { backupGames } = require('../electron/services/backup.cjs');
const { restoreBackups, planRestore } = require('../electron/services/restore.cjs');
const { listItemVersions, setVersionPinned } = require('../electron/services/retention.cjs');

async function exists(target) {
  try { await fs.access(target); return true; } catch { return false; }
}

async function makeVersionedFixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-restore-versions-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const install = path.join(base, 'Game Install');
  const saves = path.join(base, 'Saves', 'Versioned Game');
  await fs.mkdir(path.join(install, 'data'), { recursive: true });
  await fs.mkdir(saves, { recursive: true });
  await fs.writeFile(path.join(install, 'game.exe'), 'game-v1');
  await fs.writeFile(path.join(install, 'data', 'pak.dat'), 'pak-v1');
  await fs.writeFile(path.join(saves, 'slot.sav'), 'save-v1');

  const destination = path.join(base, 'Destination');
  const game = (name = 'Versioned Game') => ({
    provider: 'Other',
    name,
    id: 'versioned-game',
    installPath: install,
    installFolder: name,
    launcherFile: '',
    steamAppsDir: '',
    size: 64,
    saves: [{ folder: saves, source: 'Save folder', selected: true }],
  });
  async function backup(value) {
    await fs.writeFile(path.join(install, 'game.exe'), `game-${value}`);
    await fs.writeFile(path.join(saves, 'slot.sav'), `save-${value}`);
    const result = await backupGames({
      destination,
      games: [game()],
      includeGame: true,
      includeSaves: true,
      retention: { mode: 'all' },
    });
    assert.equal(result.ok, 1, JSON.stringify(result));
  }
  const root = path.join(destination, 'Husk', 'PC Games', 'Other', 'Versioned Game');
  return { base, install, saves, destination, root, backup, game };
}

test('restore plan supports per-component version overrides across dated versions', async (t) => {
  const fx = await makeVersionedFixture(t);
  await fx.backup('v1');
  await fx.backup('v2');
  const versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 2);
  const latest = versions.find((version) => version.latest);
  const older = versions.find((version) => !version.latest);
  const saveId = 'save:saves\\1';

  const plan = await planRestore({
    selections: [{
      root: fx.root,
      version: latest.directory,
      components: ['game', saveId],
      versionOverrides: { [saveId]: older.directory },
    }],
    custom: false,
    includePrimary: true,
    includeData: true,
    safety: true,
    safetyRoot: path.join(fx.base, 'Safety'),
    documents: path.join(fx.base, 'Documents'),
    currentSteam: '',
  });

  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.equal(plan.totals.items, 1);
  assert.equal(plan.totals.components, 2);
  const game = plan.items[0].components.find((component) => component.id === 'game');
  const save = plan.items[0].components.find((component) => component.id === saveId);
  assert.equal(game.sourceVersionId, latest.id);
  assert.equal(save.sourceVersionId, older.id);
  assert.equal(save.targets[0].target, fx.saves);
  assert.equal(save.overwrite, true);
  assert.equal(save.safety, true);
  assert.equal(plan.items[0].versions.length, 2);
  assert.ok(plan.safetyRoot);

  const result = await restoreBackups({
    selections: [{
      root: fx.root,
      version: latest.directory,
      components: ['game', saveId],
      versionOverrides: { [saveId]: older.directory },
    }],
    custom: false,
    includePrimary: true,
    includeData: true,
    safety: true,
    safetyRoot: path.join(fx.base, 'SafetyRun'),
    documents: path.join(fx.base, 'Documents'),
    currentSteam: '',
  });
  assert.equal(result.ok, 1, JSON.stringify(result));
  assert.equal(await fs.readFile(path.join(fx.install, 'game.exe'), 'utf8'), 'game-v2');
  assert.equal(await fs.readFile(path.join(fx.saves, 'slot.sav'), 'utf8'), 'save-v1');
  assert.equal(result.items[0].components.length, 2);
  assert.ok(result.items[0].components.every((component) => component.ok));
  // Restoring never prunes versions unless explicitly requested.
  assert.equal((await listItemVersions(fx.root)).length, 2);
  assert.equal(result.deletedVersions.length, 0);
});

test('restore plan reports presets, conflicts, replacement mode, and safe clips custom target', async (t) => {
  const fx = await makeVersionedFixture(t);
  await fx.backup('v1');
  const destroys = await planRestore({
    selections: [{ root: fx.root, version: fx.root, components: ['game'] }],
    custom: true,
    customDir: path.join(fx.base, 'CustomTarget'),
    includePrimary: false,
    includeData: true,
    safety: true,
    safetyRoot: path.join(fx.base, 'Safety'),
    documents: path.join(fx.base, 'Documents'),
    conflictMode: 'replace',
  });
  assert.equal(destroys.ok, true, JSON.stringify(destroys));
  assert.equal(destroys.items[0].components.length, 1);
  assert.equal(destroys.items[0].components[0].id, 'game');
  assert.equal(destroys.items[0].components[0].targets[0].target, path.join(fx.base, 'CustomTarget', 'Versioned Game'));
  assert.equal(destroys.options.conflictMode, 'replace');

  // Clips: custom restore target only when clipCustom is requested; safety copy is included.
  const clipSource = path.join(fx.base, 'ClipsOriginal');
  await fs.mkdir(clipSource, { recursive: true });
  await fs.writeFile(path.join(clipSource, 'clip.mp4'), 'clip-v1');
  await backupGames({
    destination: fx.destination,
    clips: [{ name: 'My Clips', folder: clipSource, videos: 1, images: 0, size: 7 }],
    includeGame: false,
    includeSaves: false,
  });
  const clipRoot = path.join(fx.destination, 'Husk', 'Clips', 'My Clips');
  const clipPlan = await planRestore({
    selections: [{ root: clipRoot, version: clipRoot }],
    custom: true,
    customDir: path.join(fx.base, 'CustomClips'),
    clipCustom: true,
    includePrimary: true,
    includeData: true,
    safety: true,
    safetyRoot: path.join(fx.base, 'Safety'),
    documents: path.join(fx.base, 'Documents'),
  });
  assert.equal(clipPlan.ok, true, JSON.stringify(clipPlan));
  const clipTarget = clipPlan.items[0].components[0].targets[0];
  assert.equal(clipTarget.target, path.join(fx.base, 'CustomClips', 'My Clips'));
  assert.equal(clipTarget.targetKind, 'directory');
});

test('safety copy failure aborts the component before live data is touched', async (t) => {
  const fx = await makeVersionedFixture(t);
  await fx.backup('v1');
  await fs.writeFile(path.join(fx.saves, 'slot.sav'), 'live-newer');
  const blocker = path.join(fx.base, 'safety-blocker');
  await fs.writeFile(blocker, 'this is a file, not a folder');
  const result = await restoreBackups({
    selections: [{ root: fx.root, version: fx.root, components: ['save:saves\\1'] }],
    custom: false,
    includePrimary: false,
    includeData: true,
    safety: true,
    safetyRoot: blocker,
    documents: path.join(fx.base, 'Documents'),
  });
  assert.equal(result.ok, 0);
  assert.equal(result.items[0].components[0].ok, false);
  assert.match(result.items[0].components[0].error, /Safety copy failed/);
  assert.equal(await fs.readFile(path.join(fx.saves, 'slot.sav'), 'utf8'), 'live-newer');
});

test('explicit delete-after-restore removes restored unpinned history versions but keeps pinned ones', async (t) => {
  const fx = await makeVersionedFixture(t);
  await fx.backup('v1');
  await fx.backup('v2');
  let versions = await listItemVersions(fx.root);
  const older = versions.find((version) => !version.latest);

  // First: deleteAfterRestore off leaves versions intact.
  const first = await restoreBackups({
    selections: [{ root: fx.root, version: older.directory, components: ['save:saves\\1'], versionOverrides: {} }],
    custom: false, includePrimary: false, includeData: true, safety: true,
    safetyRoot: path.join(fx.base, 'SafetyA'), documents: path.join(fx.base, 'Documents'),
    deleteAfterRestore: false,
  });
  assert.equal(first.ok, 1, JSON.stringify(first));
  assert.equal((await listItemVersions(fx.root)).length, 2);

  // Now explicitly opt in.
  const second = await restoreBackups({
    selections: [{ root: fx.root, version: older.directory, components: ['save:saves\\1'] }],
    custom: false, includePrimary: false, includeData: true, safety: true,
    safetyRoot: path.join(fx.base, 'SafetyB'), documents: path.join(fx.base, 'Documents'),
    deleteAfterRestore: true,
  });
  assert.equal(second.ok, 1, JSON.stringify(second));
  assert.equal(second.deletedVersions.length, 1);
  assert.equal(await exists(older.directory), false);
  versions = await listItemVersions(fx.root);
  assert.equal(versions.length, 1);
  assert.equal(versions[0].latest, true);

  // Pinned history version survives even with explicit opt-in.
  await fx.backup('v3');
  versions = await listItemVersions(fx.root);
  const pinnedOlder = versions.find((version) => !version.latest);
  await setVersionPinned(pinnedOlder.directory, true);
  const third = await restoreBackups({
    selections: [{ root: fx.root, version: pinnedOlder.directory, components: ['save:saves\\1'] }],
    custom: false, includePrimary: false, includeData: true, safety: false,
    documents: path.join(fx.base, 'Documents'),
    deleteAfterRestore: true,
  });
  assert.equal(third.ok, 1, JSON.stringify(third));
  assert.equal(third.deletedVersions.length, 0);
  assert.equal(await exists(pinnedOlder.directory), true);
});
