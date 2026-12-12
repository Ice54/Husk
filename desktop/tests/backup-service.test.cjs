const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { findBackups, verifyBackup, safeBackupPath } = require('../electron/services/backup-service.cjs');

const gzip = promisify(zlib.gzip);

async function makeBackup(t, { size = 5, index = true, files = { 'game/save.dat': 'hello' } } = {}) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-backup-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'Husk', 'PC Games', 'Sample Game');
  await fs.mkdir(path.join(root, 'game'), { recursive: true });
  let total = 0;
  for (const [relative, content] of Object.entries(files)) {
    await fs.writeFile(path.join(root, relative), content);
    total += Buffer.byteLength(content);
  }
  const manifest = {
    tool: 'Husk',
    name: 'Sample Game',
    kind: 'pcgame',
    provider: 'Steam',
    date: '2026-12-01 10:00',
    hasGame: true,
    complete: true,
    files: [],
    saves: [],
  };
  if (index) {
    const lines = Object.entries(files).map(([relative, content]) => JSON.stringify({ type: 'file', path: relative, size: Buffer.byteLength(content) }));
    lines.push(JSON.stringify({ type: 'end', version: 1, complete: true, count: lines.length, bytes: total, partial: 0 }));
    await fs.writeFile(path.join(root, '_integrity.jsonl.gz'), await gzip(`${lines.join('\n')}\n`));
    Object.assign(manifest, { integrityVersion: 1, integrityFileCount: lines.length - 1, integrityBytes: total, integrityComplete: true });
  }
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest));
  return { temp, root };
}

test('verifyBackup reports a complete inventory as clean', async (t) => {
  const { root } = await makeBackup(t);
  const result = await verifyBackup(root);
  assert.equal(result.hasIndex, true);
  assert.equal(result.complete, true);
  assert.equal(result.hasErrors, false);
  assert.equal(result.checked, 1);
  assert.equal(result.mismatched, 0);
  assert.deepEqual(result.issues, []);
});

test('verifyBackup catches a size mismatch and a missing file', async (t) => {
  const { root } = await makeBackup(t, { files: { 'game/save.dat': 'hello', 'game/other.dat': 'bye' } });
  await fs.writeFile(path.join(root, 'game', 'save.dat'), 'hello world');
  await fs.rm(path.join(root, 'game', 'other.dat'));
  const result = await verifyBackup(root);
  assert.equal(result.complete, true);
  assert.equal(result.hasErrors, true);
  assert.equal(result.mismatched, 1);
  assert.equal(result.missing, 1);
  assert.ok(result.issues.some((issue) => issue.includes('size differs')));
  assert.ok(result.issues.some((issue) => issue.includes('missing')));
});

test('verifyBackup flags an inventory that disagrees with the manifest', async (t) => {
  const { root } = await makeBackup(t);
  const manifestPath = path.join(root, 'manifest.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  manifest.integrityBytes = 999;
  await fs.writeFile(manifestPath, JSON.stringify(manifest));
  const result = await verifyBackup(root);
  assert.equal(result.complete, false);
  assert.ok(result.issues.some((issue) => issue.includes('incomplete or inconsistent')));
});

test('verifyBackup falls back to basic checks for a legacy backup', async (t) => {
  const { root } = await makeBackup(t, { index: false });
  const result = await verifyBackup(root);
  assert.equal(result.hasIndex, false);
  assert.equal(result.complete, true);
  assert.equal(result.checked, 0);
});

test('verifyBackup rejects unsafe inventory paths', async (t) => {
  const { root } = await makeBackup(t, { index: false });
  const lines = [
    JSON.stringify({ type: 'file', path: '../outside.txt', size: 1 }),
    JSON.stringify({ type: 'end', version: 1, complete: true, count: 1, bytes: 1, partial: 0 }),
  ];
  await fs.writeFile(path.join(root, '_integrity.jsonl.gz'), await gzip(`${lines.join('\n')}\n`));
  const manifestPath = path.join(root, 'manifest.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  Object.assign(manifest, { integrityVersion: 1, integrityFileCount: 1, integrityBytes: 1, integrityComplete: true });
  await fs.writeFile(manifestPath, JSON.stringify(manifest));
  const result = await verifyBackup(root);
  assert.equal(result.unsafe, 1);
  assert.equal(result.complete, false);
});

test('safeBackupPath refuses escapes and absolute paths', () => {
  const root = path.resolve('C:/Backups');
  assert.equal(safeBackupPath(root, 'game/a.txt'), path.join(root, 'game', 'a.txt'));
  assert.equal(safeBackupPath(root, '../escape.txt'), null);
  assert.equal(safeBackupPath(root, 'C:/Windows/system32'), null);
  assert.equal(safeBackupPath(root, ''), null);
});

test('findBackups discovers Husk and GameVault manifests without recursion loops', async (t) => {
  const { temp, root } = await makeBackup(t);
  const legacy = path.join(temp, 'GameVault', 'Emulators', 'RetroArch');
  await fs.mkdir(legacy, { recursive: true });
  await fs.writeFile(path.join(legacy, 'manifest.json'), JSON.stringify({ tool: 'GameVault', name: 'RetroArch', kind: 'emulator', saves: [{ dir: 'save', size: 10 }] }));
  const found = await findBackups([{ root: temp, ready: true }]);
  const names = found.map((item) => item.name);
  assert.ok(names.includes('Sample Game'));
  assert.ok(names.includes('RetroArch'));
  assert.equal(found.length, 2);
  assert.equal(found.find((item) => item.name === 'Sample Game').directory, path.resolve(root));
  assert.equal(found.find((item) => item.name === 'RetroArch').kind, 'Emulators');
});
