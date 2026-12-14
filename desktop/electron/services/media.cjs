const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

// Local-only media protocol for the clip player. The renderer never receives a
// Node path it can read directly: main.cjs registers the files it just listed
// and only those paths are served back to the page.

const mimeTypes = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
};

function contentType(file) {
  return mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function mediaUrl(target) {
  return `husk-media://local/${encodeURIComponent(path.resolve(String(target || '')))}`;
}

function pathFromMediaUrl(value) {
  let parsed;
  try { parsed = new URL(String(value || '')); } catch { return null; }
  if (parsed.protocol !== 'husk-media:') return null;
  const encoded = parsed.pathname.replace(/^\/+/, '');
  if (!encoded) return null;
  try { return path.resolve(decodeURIComponent(encoded)); } catch { return null; }
}

// "bytes=start-end", "bytes=start-", or "bytes=-suffix". Anything else is ignored
// and the whole file is served, which is what Chromium expects for bad ranges.
function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(value || '').trim());
  if (!match || size <= 0) return null;
  const hasStart = match[1] !== '';
  const hasEnd = match[2] !== '';
  if (!hasStart && !hasEnd) return null;
  let start;
  let end;
  if (!hasStart) {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = hasEnd ? Number(match[2]) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null;
  return { start, end: Math.min(end, size - 1) };
}

function streamResponse(file, stat, range) {
  const headers = {
    'content-type': contentType(file),
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
  };
  if (range) {
    headers['content-range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
    headers['content-length'] = String(range.end - range.start + 1);
    return new Response(Readable.toWeb(fs.createReadStream(file, { start: range.start, end: range.end })), {
      status: 206,
      headers,
    });
  }
  headers['content-length'] = String(stat.size);
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers });
}

function createMediaHandler(isAllowed) {
  return async function handleMediaRequest(request) {
    const target = pathFromMediaUrl(request.url);
    if (!target) return new Response('Bad media request', { status: 400 });
    if (!isAllowed(target)) return new Response('Media path is not allowed', { status: 403 });
    let stat;
    try { stat = await fsp.stat(target); } catch { return new Response('Not found', { status: 404 }); }
    if (!stat.isFile()) return new Response('Not a file', { status: 404 });
    const range = parseRange(request.headers.get('range'), stat.size);
    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'content-type': contentType(target),
          'accept-ranges': 'bytes',
          'content-length': String(stat.size),
          'cache-control': 'no-store',
        },
      });
    }
    return streamResponse(target, stat, range);
  };
}

function createMediaAllowlist() {
  const allowed = new Set();
  return {
    allow(target) {
      if (typeof target !== 'string' || !target) return;
      allowed.add(path.resolve(target).toLowerCase());
    },
    allowMany(targets) {
      if (!Array.isArray(targets)) return;
      for (const target of targets) this.allow(target);
    },
    has(target) {
      return allowed.has(path.resolve(String(target || '')).toLowerCase());
    },
    clear() { allowed.clear(); },
  };
}

module.exports = { mediaUrl, pathFromMediaUrl, parseRange, contentType, createMediaHandler, createMediaAllowlist };
