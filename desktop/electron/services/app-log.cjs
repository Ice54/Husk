// Activity log: keeps the last lines in memory for the Activity page and appends everything to husk.log.
const fs = require('node:fs');
const path = require('node:path');

function createAppLog(directory, options = {}) {
  const max = options.max || 600;
  const maxFileBytes = options.maxFileBytes || 5 * 1024 * 1024;
  const file = path.join(directory, 'husk.log');
  const lines = [];
  let listener = null;
  let prepared = false;

  function prepare() {
    if (prepared) return;
    prepared = true;
    try {
      fs.mkdirSync(directory, { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > maxFileBytes) fs.renameSync(file, `${file}.1`);
    } catch { /* logging must never break the app */ }
  }

  function stamp() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  function tail(count) {
    const limit = Math.max(0, Number(count) || max);
    // Make sure lines written by earlier runs are visible after a restart.
    if (!lines.length) {
      try {
        const existing = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
        lines.push(...existing.slice(-max));
      } catch { /* no log file yet */ }
    }
    return lines.slice(-limit);
  }

  return {
    file,
    filePath() { return file; },
    add(message) {
      const line = `${stamp()}  ${String(message)}`;
      lines.push(line);
      if (lines.length > max) lines.shift();
      prepare();
      try { fs.appendFileSync(file, `${line}\n`, 'utf8'); } catch { /* ignore */ }
      if (listener) { try { listener(line); } catch { /* ignore */ } }
      return line;
    },
    all() { return lines.slice(); },
    tail,
    onLine(callback) { listener = typeof callback === 'function' ? callback : null; },
    clear() { lines.length = 0; try { fs.rmSync(file, { force: true }); } catch { /* ignore */ } },
  };
}

module.exports = { createAppLog };
