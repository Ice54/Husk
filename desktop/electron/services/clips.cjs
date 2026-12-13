const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { defaultPaths } = require('./paths.cjs');

// Port of ClipScanner in backend/Clips.cs (NVIDIA / Xbox Game Bar / manual folders).
const videoExt = new Set(['.mp4', '.mkv', '.mov', '.webm', '.avi', '.m4v', '.wmv']);
const imageExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
const audioExt = new Set(['.aac', '.ac3', '.eac3', '.m4a', '.mka', '.mp3', '.wav', '.aif', '.aiff', '.caf', '.flac', '.ogg', '.opus', '.wma']);

function normalize(value) {
  return path.resolve(value).replace(/[\\/]+$/, '').toLowerCase();
}

function queryRegistryValue(key, name) {
  return new Promise((resolve) => {
    execFile('reg', ['query', key, '/v', name], { windowsHide: true, timeout: 5000 }, (error, stdout) => resolve(error ? '' : stdout));
  });
}

async function nvidiaCapturePath() {
  if (process.platform !== 'win32') return '';
  const output = await queryRegistryValue('HKCU\\Software\\NVIDIA Corporation\\Global\\ShadowPlay\\NVSPCAPS', 'DefaultPathW');
  const match = /DefaultPathW\s+REG_(\w+)\s+(.+)/i.exec(output);
  if (!match) return '';
  const kind = match[1].toUpperCase();
  const value = match[2].trim();
  if (kind === 'BINARY') {
    const hex = value.replace(/\s+/g, '');
    if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) return '';
    const text = Buffer.from(hex, 'hex').toString('utf16le').replace(/\0+$/, '');
    return text.trim();
  }
  return value;
}

async function isDirectory(target) {
  try { return (await fs.stat(target)).isDirectory(); } catch { return false; }
}

async function rootsFor(paths, customFolders) {
  const roots = [];
  const explicit = new Set();
  const nvidia = await nvidiaCapturePath();
  if (nvidia && await isDirectory(nvidia)) {
    roots.push(nvidia);
    explicit.add(normalize(nvidia));
  }
  const videos = path.join(paths.profile || '', 'Videos');
  if (videos) {
    roots.push(path.join(videos, 'NVIDIA'));
    explicit.add(normalize(path.join(videos, 'NVIDIA')));
    roots.push(path.join(videos, 'Captures'));
    roots.push(videos);
  }
  for (const folder of customFolders) {
    if (!folder) continue;
    roots.push(folder);
    explicit.add(normalize(folder));
  }
  return { roots, explicit };
}

function isSidecarFor(videoStem, audioStem) {
  if (videoStem.toLowerCase() === audioStem.toLowerCase()) return true;
  const video = videoStem.toLowerCase();
  const audio = audioStem.toLowerCase();
  if (!audio.startsWith(video) || audio.length <= video.length) return false;
  const separator = audio[video.length];
  if (!['_', '-', '.', ' '].includes(separator)) return false;
  const suffix = audio.slice(video.length + 1);
  const roles = ['mic', 'microphone', 'game', 'desktop', 'system', 'discord', 'voice', 'audio', 'track', 'capture'];
  return roles.some((role) => suffix.startsWith(role)) || suffix === '1' || suffix === '2' || suffix === '3';
}

async function scanDir(directory, depth, includeSelf, list, seen) {
  if (seen.has(normalize(directory))) return;
  seen.add(normalize(directory));
  let files = [];
  try { files = await fs.readdir(directory, { withFileTypes: true }); } catch { files = []; }
  let videos = 0;
  let images = 0;
  let size = 0;
  let newest = 0;
  let newestFile = '';
  const videoStems = [];
  const audioFiles = [];
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name).toLowerCase();
    const isVideo = videoExt.has(extension);
    const isImage = imageExt.has(extension);
    const isAudio = audioExt.has(extension);
    if (!isVideo && !isImage && !isAudio) continue;
    const full = path.join(directory, entry.name);
    let stat;
    try { stat = await fs.stat(full); } catch { continue; }
    if (isAudio) { audioFiles.push({ path: full, name: entry.name, size: stat.size }); continue; }
    size += stat.size;
    if (isVideo) {
      videos++;
      videoStems.push(path.basename(entry.name, path.extname(entry.name)));
    } else images++;
    if (isVideo && stat.mtimeMs > newest) { newest = stat.mtimeMs; newestFile = full; }
    else if (!newestFile && isImage) newestFile = full;
  }

  const countedAudio = new Set();
  for (const audio of audioFiles) {
    const stem = path.basename(audio.name, path.extname(audio.name));
    if (!videoStems.some((video) => isSidecarFor(video, stem))) continue;
    if (countedAudio.has(audio.path)) continue;
    countedAudio.add(audio.path);
    size += audio.size;
  }

  if (videos + images > 0 && includeSelf) {
    const leaf = path.basename(directory.replace(/[\\/]+$/, ''));
    const friendly = ['nvidia', 'videos', 'captures'].includes(leaf.toLowerCase()) ? 'Desktop / other captures' : leaf;
    list.push({
      name: friendly,
      folder: directory,
      videos,
      images,
      size,
      newest: newest ? new Date(newest).toISOString() : '',
      newestFile,
      checked: false,
    });
  }

  if (depth >= 2) return;
  for (const entry of files) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || entry.name.startsWith('$')) continue;
    await scanDir(path.join(directory, entry.name), depth + 1, true, list, seen);
  }
}

async function scanClips(options = {}) {
  const paths = { ...defaultPaths(), ...(options.paths || {}) };
  const { roots, explicit } = await rootsFor(paths, options.customFolders || []);
  const list = [];
  const seen = new Set();
  for (const root of roots) {
    if (!root || !(await isDirectory(root))) continue;
    await scanDir(root, 0, explicit.has(normalize(root)), list, seen);
  }
  list.sort((a, b) => String(b.newest).localeCompare(String(a.newest)));
  return list;
}

async function loadClipFiles(folder) {
  let entries = [];
  try { entries = await fs.readdir(folder, { withFileTypes: true }); } catch { entries = []; }
  const result = [];
  const audio = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name).toLowerCase();
    const isVideo = videoExt.has(extension);
    const isImage = imageExt.has(extension);
    if (!isVideo && !isImage) {
      if (audioExt.has(extension)) audio.push(path.join(folder, entry.name));
      continue;
    }
    const full = path.join(folder, entry.name);
    let stat;
    try { stat = await fs.stat(full); } catch { continue; }
    result.push({ path: full, name: entry.name, date: stat.mtime.toISOString(), size: stat.size, isVideo, audioTracks: [] });
  }
  for (const file of result) {
    if (!file.isVideo) continue;
    const stem = path.basename(file.path, path.extname(file.path));
    for (const track of audio) {
      const trackStem = path.basename(track, path.extname(track));
      if (isSidecarFor(stem, trackStem)) file.audioTracks.push(track);
    }
  }
  result.sort((a, b) => b.date.localeCompare(a.date));
  return result;
}

module.exports = { scanClips, loadClipFiles, isSidecarFor, nvidiaCapturePath };
