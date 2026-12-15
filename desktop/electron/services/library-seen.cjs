const fs = require('node:fs/promises');
const path = require('node:path');

// Remembers keys of previously scanned library items so a later scan can
// notify about newly installed games, emulators, ROM systems, or clip folders.
function createLibrarySeen(directory) {
  const file = path.join(directory, 'seen-library.json');
  let cache = null;

  async function load() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      cache = { version: 1, keys: parsed && parsed.keys && typeof parsed.keys === 'object' ? parsed.keys : {} };
    } catch {
      cache = { version: 1, keys: {} };
    }
    return cache;
  }

  return {
    file,
    async update(items) {
      const data = await load();
      const firstScan = Object.keys(data.keys).length === 0;
      const seen = new Set();
      const added = [];
      for (const item of items || []) {
        if (!item || !item.key) continue;
        seen.add(item.key);
        if (!firstScan && !data.keys[item.key]) added.push(item);
      }
      const nextKeys = {};
      for (const item of items || []) {
        if (item && item.key) nextKeys[item.key] = { kind: item.kind || '', name: item.name || '' };
      }
      data.keys = nextKeys;
      await fs.mkdir(directory, { recursive: true });
      const temp = `${file}.tmp`;
      await fs.writeFile(temp, JSON.stringify(data, null, 2), 'utf8');
      try { await fs.rename(temp, file); } catch { await fs.rm(file, { force: true }); await fs.rename(temp, file); }
      return { firstScan, added, seen };
    },
  };
}

module.exports = { createLibrarySeen };
