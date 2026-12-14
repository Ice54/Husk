const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { mediaUrl, pathFromMediaUrl, parseRange, createMediaHandler, createMediaAllowlist } = require('../electron/services/media.cjs');

test('mediaUrl round-trips Windows paths without exposing them as file URLs', () => {
  const target = 'C:\\Users\\Someone\\Videos\\NVIDIA\\Game\\Clip.mp4';
  const url = mediaUrl(target);
  assert.match(url, /^husk-media:\/\/local\//);
  assert.equal(pathFromMediaUrl(url), path.resolve(target));
  assert.equal(pathFromMediaUrl('file:///C:/secret.mp4'), null);
});

test('parseRange handles open, closed, suffix and bad ranges', () => {
  assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(parseRange('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange('bytes=90-500', 100), { start: 90, end: 99 });
  assert.equal(parseRange('bytes=100-', 100), null);
  assert.equal(parseRange('bytes=9-2', 100), null);
  assert.equal(parseRange('', 100), null);
});

test('media handler serves only allowed paths and supports byte ranges', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-media-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const file = path.join(base, 'clip.mp4');
  await fs.writeFile(file, '0123456789');

  const allowlist = createMediaAllowlist();
  const handler = createMediaHandler((target) => allowlist.has(target));
  const request = (headers = {}) => ({
    url: mediaUrl(file),
    method: 'GET',
    headers: new Headers(headers),
  });

  const denied = await handler(request());
  assert.equal(denied.status, 403);

  allowlist.allow(file);
  const full = await handler(request());
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  assert.equal(await full.text(), '0123456789');

  const partial = await handler(request({ range: 'bytes=2-5' }));
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await partial.text(), '2345');
});
