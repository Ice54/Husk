const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

// ffmpeg is only used locally: mixing embedded microphone/game audio tracks for
// playback, trimming a copy of a clip, and saving a frame. The original clip is
// never modified. Mirrors backend/Clips.cs (Ffmpeg) from the C# app.
const downloadUrl = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';

function isFile(target) {
  try { return fs.statSync(target).isFile(); } catch { return false; }
}

function findFfmpeg(options = {}) {
  const candidates = [];
  if (options.appDir) candidates.push(path.join(options.appDir, 'ffmpeg.exe'));
  if (options.appData) candidates.push(path.join(options.appData, 'Husk', 'ffmpeg', 'ffmpeg.exe'));
  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate;
  }
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    const clean = dir.trim();
    if (!clean) continue;
    const candidate = path.join(clean, 'ffmpeg.exe');
    if (isFile(candidate)) return candidate;
  }
  return null;
}

function run(exe, args, options = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolve({ ok: false, output: error && error.message ? error.message : String(error) });
      return;
    }
    let stdout = '';
    let stderr = '';
    const limit = 4 * 1024 * 1024;
    child.stdout.on('data', (chunk) => { if (stdout.length < limit) stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { if (stderr.length < limit) stderr += String(chunk); });
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    child.on('error', (error) => finish({ ok: false, output: error && error.message ? error.message : String(error) }));
    child.on('close', (code) => finish({ ok: code === 0, code, output: (stderr || stdout).trim() }));
    if (options.timeout) {
      setTimeout(() => {
        try { child.kill(); } catch { }
        finish({ ok: false, output: 'ffmpeg timed out.' });
      }, options.timeout);
    }
  });
}

async function audioTrackCount(exe, file, options = {}) {
  if (!exe || !file) return 0;
  const result = await run(exe, ['-hide_banner', '-i', file], { timeout: options.timeout || 30000 });
  const matches = result.output.match(/Stream #0:\d+.*?Audio:/gi);
  return matches ? matches.length : 0;
}

async function fileKey(target) {
  try {
    const stat = await fsp.stat(target);
    return `${path.resolve(target)}|${stat.size}|${stat.mtimeMs}`;
  } catch {
    return `${path.resolve(target)}|missing`;
  }
}

function mixName(keys) {
  const source = ['mix-v1', ...keys].join('|');
  return crypto.createHash('sha256').update(source).digest('hex');
}

function trackLabel(file) {
  const stem = path.basename(file, path.extname(file));
  const match = /(?:^|[._\-\s])(mic|microphone|game|desktop|system|discord|voice|audio|track|capture)(?:\d+)?$/i.exec(stem);
  if (!match) return path.basename(file);
  const name = match[1].toLowerCase();
  if (name === 'microphone') return 'Microphone';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function clampVolume(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.max(0, Math.min(2, number));
}

async function pruneMixCache(directory, keep) {
  try {
    const entries = await fsp.readdir(directory, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.m4a') continue;
      const full = path.join(directory, entry.name);
      try { files.push({ full, stat: await fsp.stat(full) }); } catch { }
    }
    files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
    let bytes = 0;
    let kept = 0;
    for (const file of files) {
      if (path.resolve(file.full) === path.resolve(keep)) { bytes += file.stat.size; kept++; continue; }
      if (kept < 6 && bytes < 300 * 1024 * 1024) { bytes += file.stat.size; kept++; continue; }
      await fsp.rm(file.full, { force: true }).catch(() => { });
    }
  } catch { }
}

// Returns { ok, trackCount, mixPath, error }. mixPath is empty when the file has
// one or no audio tracks, in which case the video's own default audio is used.
// `volumes` is one 0..2 gain per audio track (embedded streams first, then sidecars).
async function prepareAudioMix(options = {}) {
  const video = typeof options.video === 'string' ? options.video : '';
  const sidecars = Array.isArray(options.sidecars)
    ? options.sidecars.filter((value) => typeof value === 'string' && value)
    : [];
  const volumes = Array.isArray(options.volumes) ? options.volumes : [];
  const result = { ok: true, trackCount: 0, mixPath: '', error: '' };
  if (!video) return { ok: false, trackCount: 0, mixPath: '', error: 'No clip selected.' };
  const exe = options.exe || findFfmpeg(options);
  if (!exe) return { ok: false, trackCount: 0, mixPath: '', error: 'ffmpeg is not available.' };
  const embedded = await audioTrackCount(exe, video);
  result.trackCount = embedded + sidecars.length;
  if (result.trackCount <= 1) return result;

  const directory = options.cacheDirectory;
  if (!directory) return { ok: false, trackCount: result.trackCount, mixPath: '', error: 'No audio cache folder.' };
  await fsp.mkdir(directory, { recursive: true });
  const keys = [await fileKey(video)];
  for (const sidecar of sidecars) keys.push(await fileKey(sidecar));
  keys.push(`vol:${Array.from({ length: embedded + sidecars.length }, (_, index) => clampVolume(volumes[index]).toFixed(2)).join(',')}`);
  const target = path.join(directory, `${mixName(keys)}.m4a`);
  try {
    const stat = await fsp.stat(target);
    if (stat.size > 1024) {
      await fsp.utimes(target, new Date(), new Date()).catch(() => { });
      result.mixPath = target;
      return result;
    }
  } catch { }

  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', video];
  const labels = [];
  for (let index = 0; index < embedded; index++) labels.push(`[0:a:${index}]`);
  let input = 1;
  for (const sidecar of sidecars) {
    args.push('-i', sidecar);
    labels.push(`[${input}:a:0]`);
    input++;
  }
  const parts = labels.map((label, index) => `${label}volume=${clampVolume(volumes[index]).toFixed(2)}[v${index}]`);
  const mixInputs = labels.map((_, index) => `[v${index}]`).join('');
  const filter = `${parts.join(';')};${mixInputs}amix=inputs=${labels.length}:duration=longest:dropout_transition=0:normalize=1[mix]`;
  const temp = `${target}.${crypto.randomBytes(6).toString('hex')}.part`;
  args.push(
    '-filter_complex_threads', '1',
    '-filter_complex', filter,
    '-map', '[mix]',
    '-vn',
    '-c:a', 'aac',
    '-threads', '1',
    '-b:a', '192k',
    '-f', 'ipod',
    temp,
  );
  const mixed = await run(exe, args, { timeout: 20 * 60 * 1000 });
  let size = 0;
  try { size = (await fsp.stat(temp)).size; } catch { }
  if (!mixed.ok || size <= 1024) {
    await fsp.rm(temp, { force: true }).catch(() => { });
    return { ok: false, trackCount: result.trackCount, mixPath: '', error: mixed.output.slice(-500) };
  }
  await fsp.rm(target, { force: true }).catch(() => { });
  await fsp.rename(temp, target);
  await pruneMixCache(directory, target);
  result.mixPath = target;
  return result;
}

async function pruneTrackCache(directory, keepPaths) {
  const keep = new Set(keepPaths.map((value) => path.resolve(value)));
  try {
    const entries = await fsp.readdir(directory, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.m4a') continue;
      const full = path.join(directory, entry.name);
      try { files.push({ full, stat: await fsp.stat(full) }); } catch { }
    }
    files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
    let bytes = 0;
    let kept = 0;
    for (const file of files) {
      if (keep.has(path.resolve(file.full))) { bytes += file.stat.size; kept++; continue; }
      if (kept < 12 && bytes < 400 * 1024 * 1024) { bytes += file.stat.size; kept++; continue; }
      await fsp.rm(file.full, { force: true }).catch(() => { });
    }
  } catch { }
}

async function extractTrack(exe, video, index, target) {
  const attempts = [
    ['-c:a', 'copy'],
    ['-c:a', 'aac', '-b:a', '192k'],
  ];
  let error = '';
  for (const codec of attempts) {
    const temp = `${target}.${crypto.randomBytes(6).toString('hex')}.part`;
    const args = [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', video,
      '-map', `0:a:${index}`,
      '-vn',
      ...codec,
      '-f', 'ipod',
      temp,
    ];
    const result = await run(exe, args, { timeout: 10 * 60 * 1000 });
    let size = 0;
    try { size = (await fsp.stat(temp)).size; } catch { }
    if (result.ok && size > 1024) {
      await fsp.rm(target, { force: true }).catch(() => { });
      await fsp.rename(temp, target);
      return { ok: true, error: '' };
    }
    error = result.output.slice(-400);
    await fsp.rm(temp, { force: true }).catch(() => { });
  }
  return { ok: false, error };
}

// Extracts each audio stream as a separately playable file so the player can show
// one volume slider per track. Returns { ok, ffmpeg, trackCount, tracks, error }.
async function prepareAudioTracks(options = {}) {
  const video = typeof options.video === 'string' ? options.video : '';
  const sidecars = Array.isArray(options.sidecars)
    ? options.sidecars.filter((value) => typeof value === 'string' && value)
    : [];
  const result = { ok: true, ffmpeg: false, trackCount: 0, tracks: [], error: '' };
  if (!video) return { ...result, ok: false, error: 'No clip selected.' };
  const exe = options.exe || findFfmpeg(options);
  result.ffmpeg = !!exe;
  const embedded = exe ? await audioTrackCount(exe, video) : 0;
  result.trackCount = embedded + sidecars.length;
  if (result.trackCount === 0 || (result.trackCount === 1 && sidecars.length === 0)) return result;

  if (!exe) {
    result.tracks = sidecars.map((file, index) => ({ path: file, label: trackLabel(file), kind: 'sidecar', index }));
    return result;
  }

  const directory = options.cacheDirectory ? path.join(options.cacheDirectory, 'tracks') : '';
  if (!directory) return { ...result, ok: false, error: 'No audio cache folder.' };
  await fsp.mkdir(directory, { recursive: true });
  const keys = [await fileKey(video)];
  for (const sidecar of sidecars) keys.push(await fileKey(sidecar));
  const base = mixName(keys);
  const tracks = [];
  const keep = [];
  for (let index = 0; index < embedded; index++) {
    const target = path.join(directory, `${base}-a${index}.m4a`);
    let available = false;
    try { available = (await fsp.stat(target)).size > 1024; } catch { }
    if (available) await fsp.utimes(target, new Date(), new Date()).catch(() => { });
    else {
      const extracted = await extractTrack(exe, video, index, target);
      available = extracted.ok;
      if (!available && !result.error) result.error = extracted.error;
    }
    if (available) {
      tracks.push({ path: target, label: `Track ${index + 1}`, kind: 'embedded', index });
      keep.push(target);
    }
  }
  for (const file of sidecars) {
    tracks.push({ path: file, label: trackLabel(file), kind: 'sidecar', index: tracks.length });
  }
  if (keep.length) await pruneTrackCache(directory, keep);
  result.tracks = tracks;
  if (tracks.length === 0) {
    result.ok = false;
    result.error = result.error || 'No playable audio tracks.';
  }
  return result;
}

async function walkForFfmpeg(directory, depth = 0) {
  if (depth > 4) return '';
  let entries = [];
  try { entries = await fsp.readdir(directory, { withFileTypes: true }); } catch { return ''; }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === 'ffmpeg.exe') {
      const parent = path.basename(path.dirname(full)).toLowerCase();
      if (parent === 'bin') return full;
    }
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = await walkForFfmpeg(path.join(directory, entry.name), depth + 1);
    if (found) return found;
  }
  return '';
}

async function extractZip(zip, targetDirectory) {
  const tar = await run(process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar.exe', ['-xf', zip, '-C', targetDirectory], { timeout: 5 * 60 * 1000 });
  if (tar.ok) return true;
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  const powershell = await run('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
    `Expand-Archive -LiteralPath ${quote(zip)} -DestinationPath ${quote(targetDirectory)} -Force`,
  ], { timeout: 5 * 60 * 1000 });
  return powershell.ok;
}

async function downloadFfmpeg(options = {}) {
  const appData = options.appData;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (!appData || typeof fetchImpl !== 'function') return { ok: false, path: '', error: 'Download is not available.' };
  const directory = path.join(appData, 'Husk', 'ffmpeg');
  const zip = path.join(directory, 'ffmpeg.zip');
  const extractDir = path.join(directory, 'extract');
  let lastReport = 0;
  try {
    await fsp.mkdir(directory, { recursive: true });
    const response = await fetchImpl(downloadUrl, { headers: { 'User-Agent': 'Husk/2.0' }, redirect: 'follow' });
    if (!response || !response.ok || !response.body) throw new Error(`Download failed (${response ? response.status : 'no response'}).`);
    const total = Number(response.headers.get('content-length')) || 0;
    let received = 0;
    const handle = await fsp.open(zip, 'w');
    try {
      for await (const chunk of Readable.fromWeb(response.body)) {
        await handle.write(chunk);
        received += chunk.length;
        if (options.onProgress) {
          const now = Date.now();
          if (now - lastReport > 500 || received === total) {
            lastReport = now;
            options.onProgress({ received, total });
          }
        }
      }
    } finally {
      await handle.close();
    }
    if (received <= 1024) throw new Error('The ffmpeg download was empty.');
    await fsp.rm(extractDir, { recursive: true, force: true });
    await fsp.mkdir(extractDir, { recursive: true });
    if (!await extractZip(zip, extractDir)) throw new Error('Could not unpack the ffmpeg download.');
    const found = await walkForFfmpeg(extractDir);
    if (!found) throw new Error('The download did not contain ffmpeg.exe.');
    const target = path.join(directory, 'ffmpeg.exe');
    await fsp.copyFile(found, target);
    return { ok: true, path: target, error: '' };
  } catch (error) {
    return { ok: false, path: '', error: error && error.message ? error.message : String(error) };
  } finally {
    await fsp.rm(zip, { force: true }).catch(() => { });
    await fsp.rm(extractDir, { recursive: true, force: true }).catch(() => { });
  }
}

async function exportTrim(exe, options = {}) {
  const source = options.source;
  const destination = options.destination;
  if (!exe || !source || !destination) return { ok: false, output: 'Missing ffmpeg or file path.' };
  const start = Math.max(0, Number(options.start) || 0);
  const length = Math.max(0.05, Number(options.length) || 0);
  const args = ['-hide_banner', '-y', '-ss', start.toFixed(3), '-i', source];
  if (options.mixPath) {
    args.push('-ss', start.toFixed(3), '-i', options.mixPath, '-t', length.toFixed(3), '-map', '0:v:0', '-map', '1:a:0');
  } else {
    args.push('-t', length.toFixed(3));
  }
  if (options.precise) args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac');
  else if (options.mixPath) args.push('-c:v', 'copy', '-c:a', 'copy');
  else args.push('-c', 'copy');
  args.push(destination);
  return run(exe, args, { timeout: 60 * 60 * 1000 });
}

async function saveFrame(exe, options = {}) {
  const source = options.source;
  const destination = options.destination;
  if (!exe || !source || !destination) return { ok: false, output: 'Missing ffmpeg or file path.' };
  const position = Math.max(0, Number(options.position) || 0);
  return run(exe, ['-y', '-ss', position.toFixed(3), '-i', source, '-frames:v', '1', destination], { timeout: 5 * 60 * 1000 });
}

module.exports = { findFfmpeg, audioTrackCount, prepareAudioMix, prepareAudioTracks, downloadFfmpeg, exportTrim, saveFrame, run };
