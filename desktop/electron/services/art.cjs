const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

// Cover-art cache shared with the C# app (%AppData%\Husk\art). Same sources: Steam CDN,
// SteamGridDB (optional key), libretro thumbnails, plus Electron file icons / video thumbnails.
const negativeDays = 3;
const userAgent = 'Mozilla/5.0 Husk/2.0';

function normalizeName(value) {
  const clean = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean.startsWith('the') && clean.length > 6 ? clean.slice(3) : clean;
}

function hashKey(value) {
  return crypto.createHash('sha1').update(value).digest('hex');
}

function createArtStore(options = {}) {
  const directory = options.directory;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const getIcon = options.getIcon || null;
  const getThumbnail = options.getThumbnail || null;
  const memory = new Map();
  const inflight = new Map();
  const maxMemory = 600;
  let ready = false;

  async function ensureDirectory() {
    if (ready) return;
    await fs.mkdir(directory, { recursive: true });
    ready = true;
  }

  async function fetchBinary(url, settings = {}) {
    if (typeof fetchImpl !== 'function' || typeof url !== 'string' || !url) return null;
    const timeout = Number(settings.timeout) || 12000;
    const minBytes = Number(settings.minBytes) || 1000;
    const headers = { 'User-Agent': userAgent };
    if (settings.bearer) headers.Authorization = `Bearer ${settings.bearer}`;
    let response;
    try {
      response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeout) });
    } catch { return null; }
    if (!response || !response.ok) return null;
    let data;
    try { data = Buffer.from(await response.arrayBuffer()); } catch { return null; }
    if (data.length < minBytes) return null;
    const mime = String(response.headers.get('content-type') || 'image/jpeg').split(';')[0].trim() || 'image/jpeg';
    return { data, mime };
  }

  async function fetchJson(url, settings = {}) {
    if (typeof fetchImpl !== 'function') return null;
    const headers = { 'User-Agent': userAgent };
    if (settings.bearer) headers.Authorization = `Bearer ${settings.bearer}`;
    try {
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(Number(settings.timeout) || 10000) });
      if (!response || !response.ok) return null;
      return await response.json();
    } catch { return null; }
  }

  async function steamImage(id) {
    const files = ['library_600x900_2x.jpg', 'library_600x900.jpg', 'header.jpg'];
    for (const host of ['https://cdn.cloudflare.steamstatic.com', 'https://shared.cloudflare.steamstatic.com']) {
      const prefix = host.includes('shared.') ? 'store_item_assets/steam' : 'steam';
      for (const file of files) {
        const found = await fetchBinary(`${host}/${prefix}/apps/${id}/${file}`, { minBytes: 2000 });
        if (found) return found;
      }
    }
    return null;
  }

  async function findSteamId(name) {
    const json = await fetchJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&l=english&cc=US`);
    const items = json && Array.isArray(json.items) ? json.items : [];
    const query = normalizeName(name);
    let best = '';
    let loose = '';
    for (const item of items) {
      if (!item) continue;
      const itemName = normalizeName(item.name);
      const id = String(item.id || '');
      if (!id || !itemName) continue;
      if (itemName === query) { best = id; break; }
      if (!loose && query.length >= 5 && itemName.length >= 5 && (itemName.startsWith(query) || query.startsWith(itemName))) loose = id;
    }
    return best || loose;
  }

  async function gridDb(name, key) {
    if (!key) return null;
    const search = await fetchJson(`https://www.steamgriddb.com/api/v2/search/autocomplete/${encodeURIComponent(name)}`, { bearer: key });
    const id = search && search.data && search.data[0] ? String(search.data[0].id || '') : '';
    if (!id) return null;
    const grids = await fetchJson(`https://www.steamgriddb.com/api/v2/grids/game/${id}?dimensions=600x900&types=static`, { bearer: key });
    const url = grids && grids.data && grids.data[0] ? String(grids.data[0].url || '') : '';
    if (!url) return null;
    return fetchBinary(url, { timeout: 15000 });
  }

  function libretroName(title) {
    const bad = new Set(['&', '*', '/', ':', '`', '<', '>', '?', '\\', '|', '"']);
    return Array.from(String(title || '')).map((char) => (bad.has(char) ? '_' : char)).join('');
  }

  async function libretro(system, title) {
    const escaped = libretroName(title);
    const tries = [escaped];
    const at = escaped.indexOf(' (');
    const base = at > 0 ? escaped.slice(0, at) : escaped;
    for (const region of [' (USA)', ' (Europe)', ' (World)', ' (USA, Europe)', ' (Japan)']) {
      if (base + region !== escaped) tries.push(base + region);
    }
    for (const name of tries) {
      const url = `https://thumbnails.libretro.com/${encodeURIComponent(system)}/Named_Boxarts/${encodeURIComponent(name)}.png`;
      const found = await fetchBinary(url, { timeout: 8000 });
      if (found) return found;
    }
    return null;
  }

  async function resolve(request, context) {
    if (request.type === 'steam') return steamImage(request.id);
    if (request.type === 'search') {
      const id = await findSteamId(request.name);
      if (id) {
        const found = await steamImage(id);
        if (found) return found;
      }
      return gridDb(request.name, context.gridKey);
    }
    if (request.type === 'libretro') return libretro(request.system, request.title);
    if (request.type === 'icon') {
      if (!getIcon) return null;
      const data = await getIcon(request.file);
      return data && data.length ? { data, mime: 'image/png' } : null;
    }
    if (request.type === 'thumbnail') {
      if (!getThumbnail) return null;
      const data = await getThumbnail(request.file);
      return data && data.length ? { data, mime: 'image/jpeg' } : null;
    }
    return null;
  }

  function cacheKey(request) {
    if (request.type === 'steam') return `steam|${request.id}`;
    if (request.type === 'search') return `search|${request.name}|${request.gridKey ? 'k' : ''}`;
    if (request.type === 'libretro') return `libretro|${request.system}|${request.title}`;
    if (request.type === 'icon') return `icon|${request.file}`;
    return `thumbnail|${request.file}`;
  }

  async function get(request, context = {}) {
    if (!request || typeof request !== 'object') return null;
    const key = cacheKey(request);
    if (memory.has(key)) return memory.get(key);
    const hash = hashKey(key);
    const imageFile = path.join(directory, `${hash}.img`);
    const mimeFile = path.join(directory, `${hash}.mime`);
    const noneFile = path.join(directory, `${hash}.none`);

    await ensureDirectory();
    try {
      const data = await fs.readFile(imageFile);
      let mime = 'image/jpeg';
      try { mime = (await fs.readFile(mimeFile, 'utf8')).trim() || mime; } catch { }
      const value = `data:${mime};base64,${data.toString('base64')}`;
      remember(key, value);
      return value;
    } catch { }
    try {
      const stat = await fs.stat(noneFile);
      if (Date.now() - stat.mtimeMs < negativeDays * 24 * 60 * 60 * 1000) return null;
    } catch { }

    if (inflight.has(key)) return inflight.get(key);
    const job = (async () => {
      const found = await resolve(request, context);
      if (!found || !found.data || !found.data.length) {
        await fs.writeFile(noneFile, 'x', 'utf8').catch(() => { });
        return null;
      }
      await fs.writeFile(imageFile, found.data).catch(() => { });
      await fs.writeFile(mimeFile, found.mime || 'image/jpeg', 'utf8').catch(() => { });
      await fs.rm(noneFile, { force: true }).catch(() => { });
      const value = `data:${found.mime || 'image/jpeg'};base64,${found.data.toString('base64')}`;
      remember(key, value);
      return value;
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job;
  }

  function remember(key, value) {
    memory.set(key, value);
    while (memory.size > maxMemory) {
      const oldest = memory.keys().next().value;
      memory.delete(oldest);
    }
  }

  return { get, directory };
}

function artDirectory(appData) {
  return path.join(appData, 'Husk', 'art');
}

module.exports = { createArtStore, artDirectory, normalizeName };
