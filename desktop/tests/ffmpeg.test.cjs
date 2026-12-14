const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { findFfmpeg } = require('../electron/services/ffmpeg.cjs');

test('findFfmpeg prefers a copy next to the app, then AppData', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-ffmpeg-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const appDir = path.join(base, 'app');
  const appData = path.join(base, 'roaming');
  const dataDir = path.join(appData, 'Husk', 'ffmpeg');
  await fs.mkdir(appDir, { recursive: true });
  await fs.mkdir(dataDir, { recursive: true });

  const fromData = path.join(dataDir, 'ffmpeg.exe');
  await fs.writeFile(fromData, 'stub');
  assert.equal(findFfmpeg({ appDir, appData }), fromData);

  const fromApp = path.join(appDir, 'ffmpeg.exe');
  await fs.writeFile(fromApp, 'stub');
  assert.equal(findFfmpeg({ appDir, appData }), fromApp);
});
