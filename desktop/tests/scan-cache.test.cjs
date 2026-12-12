const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { createScanCache, version } = require('../electron/services/scan-cache.cjs');

const gzip = promisify(zlib.gzip);

test('scan cache stores games for a fingerprint and rejects a different one', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-cache-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const cache = createScanCache(temp);
  const payload = { games: [{ provider: 'Steam', name: 'Game' }], notes: ['note'], watchPaths: ['C:\\Games'], steamRoot: 'C:\\Steam' };
  const saved = await cache.save('print-1', 'C:\\|D:\\', payload);
  assert.ok(saved.savedUtc > 0);
  const loaded = await cache.load('print-1');
  assert.equal(loaded.fingerprint, 'print-1');
  assert.deepEqual(loaded.games, payload.games);
  assert.deepEqual(loaded.notes, payload.notes);
  assert.equal(await cache.load('print-2'), null);
});

test('scan cache ignores entries older than 24 hours', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-cache-old-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const cache = createScanCache(temp);
  const stale = { version, savedUtc: Date.now() - 25 * 60 * 60 * 1000, fingerprint: 'old', driveSignature: '', games: [], notes: [], watchPaths: [] };
  await fs.writeFile(path.join(temp, 'scan-cache.json.gz'), await gzip(Buffer.from(JSON.stringify(stale), 'utf8')));
  assert.equal(await cache.load('old'), null);
});

test('scan cache ignores corrupt files', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-cache-bad-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const cache = createScanCache(temp);
  await fs.writeFile(path.join(temp, 'scan-cache.json.gz'), 'not gzip');
  assert.equal(await cache.load('anything'), null);
});
