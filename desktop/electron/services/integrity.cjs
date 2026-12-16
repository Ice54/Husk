const fs = require('node:fs/promises');
const path = require('node:path');
const { createWriteStream, createReadStream } = require('node:fs');
const { createGzip } = require('node:zlib');
const { once } = require('node:events');
const crypto = require('node:crypto');

async function hashFile(filename) {
  const hash = crypto.createHash('sha256');
  const stream = createReadStream(filename);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

// Writes the same format as backend/Integrity.cs: one JSON line per file plus an end footer.
// New backups may add an optional sha256 field when deep verification is enabled; older readers ignore it.
async function buildIntegrityIndex(root, options = {}) {
  const indexPath = path.join(root, options.filename || '_integrity.jsonl.gz');
  const temp = `${indexPath}.tmp`;
  const onProgress = options.onProgress || (() => {});
  const deep = options.deep === true;
  let count = 0;
  let bytes = 0;
  let partial = 0;
  let complete = true;
  let written = false;

  const gzip = createGzip();
  const output = createWriteStream(temp);
  gzip.pipe(output);
  const finished = once(output, 'close');

  const write = (record) => {
    if (!gzip.write(`${JSON.stringify(record)}\n`)) return once(gzip, 'drain');
    return undefined;
  };

  try {
    const stack = [root];
    while (stack.length) {
      const directory = stack.pop();
      let entries;
      try { entries = await fs.readdir(directory, { withFileTypes: true }); }
      catch { complete = false; continue; }
      for (const entry of entries) {
        const full = path.join(directory, entry.name);
        if (path.resolve(full) === path.resolve(indexPath) || path.resolve(full) === path.resolve(temp)) continue;
        let stat;
        try { stat = await fs.lstat(full); } catch { complete = false; continue; }
        if (stat.isSymbolicLink()) { complete = false; continue; }
        if (stat.isDirectory()) { stack.push(full); continue; }
        if (!stat.isFile()) continue;
        if (entry.name.toLowerCase().endsWith('.gvpart')) { partial++; complete = false; continue; }
        const relative = path.relative(root, full).replace(/\//g, '\\');
        const record = { type: 'file', path: relative, size: stat.size };
        if (deep) {
          try { record.sha256 = await hashFile(full); } catch { complete = false; }
        }
        await write(record);
        count++;
        bytes += stat.size;
        if (count % 500 === 0) onProgress({ indexed: count, bytes });
      }
    }

    await write({ type: 'end', version: 1, count, bytes, partial, complete, ...(deep ? { hashes: 'sha256' } : {}) });
    gzip.end();
    await finished;
    await fs.rm(indexPath, { force: true });
    await fs.rename(temp, indexPath);
    written = true;
  } catch {
    try { gzip.destroy(); } catch { }
    try { output.destroy(); } catch { }
    await fs.rm(temp, { force: true }).catch(() => { });
    complete = false;
  }

  return { written, count, bytes, partial, complete };
}

module.exports = { buildIntegrityIndex, hashFile };
