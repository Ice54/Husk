const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const version = 2;
const maxAgeMs = 24 * 60 * 60 * 1000;

function createScanCache(directory) {
  const file = path.join(directory, 'scan-cache.json.gz');

  return {
    async load(fingerprint) {
      let text;
      try { text = (await gunzip(await fs.readFile(file))).toString('utf8'); } catch { return null; }
      let data;
      try { data = JSON.parse(text); } catch { return null; }
      if (!data || data.version !== version) return null;
      if (String(data.fingerprint || '') !== String(fingerprint || '')) return null;
      const savedUtc = Number(data.savedUtc || 0);
      if (!savedUtc || Date.now() - savedUtc > maxAgeMs) return null;
      return data;
    },
    async save(fingerprint, driveSignature, payload) {
      await fs.mkdir(directory, { recursive: true });
      const temp = `${file}.tmp`;
      const data = {
        version,
        savedUtc: Date.now(),
        fingerprint: String(fingerprint || ''),
        driveSignature: String(driveSignature || ''),
        games: payload.games || [],
        emulators: payload.emulators || [],
        roms: payload.roms || [],
        clips: payload.clips || [],
        notes: payload.notes || [],
        watchPaths: payload.watchPaths || [],
        steamRoot: payload.steamRoot || '',
      };
      await fs.writeFile(temp, await gzip(Buffer.from(JSON.stringify(data), 'utf8')));
      try { await fs.rename(temp, file); }
      catch { await fs.rm(file, { force: true }); await fs.rename(temp, file); }
      return data;
    },
  };
}

module.exports = { createScanCache, maxAgeMs, version };
