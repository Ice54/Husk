const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, nativeImage, protocol, shell } = require('electron');
const { createSettingsStore } = require('./services/settings.cjs');
const { listDrives } = require('./services/drives.cjs');
const { findBackups, verifyBackup } = require('./services/backup-service.cjs');
const { scanGames, scoreDriveSignature, scanVersion, findSteamRoot } = require('./services/scanner.cjs');
const { scanEmulators, measureTree } = require('./services/emulators.cjs');
const { scanRoms } = require('./services/roms.cjs');
const { scanClips, loadClipFiles } = require('./services/clips.cjs');
const { createArtStore, artDirectory } = require('./services/art.cjs');
const { defaultPaths } = require('./services/paths.cjs');
const { createScanCache } = require('./services/scan-cache.cjs');
const { backupGames } = require('./services/backup.cjs');
const { readBackupDetail, restoreBackups } = require('./services/restore.cjs');
const { createMediaHandler, createMediaAllowlist, mediaUrl } = require('./services/media.cjs');
const { findFfmpeg, prepareAudioMix, prepareAudioTracks, downloadFfmpeg, exportTrim, saveFrame } = require('./services/ffmpeg.cjs');
const { createJobControl } = require('./services/job-control.cjs');
const { createAppLog } = require('./services/app-log.cjs');
const { isElevated, restartCommand } = require('./services/windows-admin.cjs');
const { spawn } = require('node:child_process');

app.setName('Husk');
app.setAppUserModelId('app.husk.desktop');

// Media is served through a custom scheme so <video> gets byte ranges and the
// renderer never needs a Node path or the file:// protocol.
protocol.registerSchemesAsPrivileged([{
  scheme: 'husk-media',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true },
}]);

let mainWindow;
let backupJob = null;
let restoreJob = null;
let scanWatchers = [];
let scanWatchTimer = null;
const mediaAllowlist = createMediaAllowlist();
const settings = createSettingsStore(app.getPath('userData'), app.getPath('appData'));
const scanCache = createScanCache(app.getPath('userData'));
const appLog = createAppLog(app.getPath('userData'));
appLog.add('Husk desktop started.');
const art = createArtStore({
  directory: artDirectory(app.getPath('appData')),
  getIcon: async (file) => {
    try {
      const image = await app.getFileIcon(file, { size: 'large' });
      return image && !image.isEmpty() ? image.toPNG() : null;
    } catch { return null; }
  },
  getThumbnail: async (file) => {
    try {
      let image = await nativeImage.createThumbnailFromPath(file, { width: 480, height: 270 });
      if (!image || image.isEmpty()) image = nativeImage.createFromPath(file);
      if (!image || image.isEmpty()) return null;
      return image.resize({ width: 480, quality: 'good' }).toJPEG(82);
    } catch { return null; }
  },
});

function sendEvent(message) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('husk:event', message);
}

function logLine(message) {
  const line = appLog.add(message);
  sendEvent({ event: 'log', line });
  return line;
}

function disposeScanWatchers() {
  for (const watcher of scanWatchers) { try { watcher.close(); } catch { /* ignore */ } }
  scanWatchers = [];
  if (scanWatchTimer) { clearTimeout(scanWatchTimer); scanWatchTimer = null; }
}

function updateScanWatchers(paths) {
  disposeScanWatchers();
  const unique = Array.from(new Set((Array.isArray(paths) ? paths : []).filter((value) => typeof value === 'string' && value.trim()).map((value) => path.resolve(value))));
  for (const dir of unique.slice(0, 200)) {
    try {
      const watcher = fsSync.watch(dir, { persistent: false }, () => {
        if (scanWatchTimer) clearTimeout(scanWatchTimer);
        scanWatchTimer = setTimeout(() => {
          scanWatchTimer = null;
          sendEvent({ event: 'library-changed' });
          logLine('Library folders changed. Rescan to pick up new items.');
        }, 1500);
      });
      watcher.on('error', () => {});
      scanWatchers.push(watcher);
    } catch { /* ignore inaccessible watch path */ }
  }
}

function assertMainWindow(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Untrusted renderer');
}

function validateGames(value) {
  if (!Array.isArray(value) || value.length > 2000) throw new TypeError('Invalid game selection');
  return value.map((game) => {
    if (!game || typeof game !== 'object') throw new TypeError('Invalid game entry');
    const installPath = typeof game.installPath === 'string' && game.installPath.length <= 32760 ? game.installPath : '';
    if (!installPath) throw new TypeError('A selected game has no install path');
    const saves = Array.isArray(game.saves) ? game.saves.slice(0, 500).map((save) => ({
      folder: save && typeof save.folder === 'string' && save.folder.length <= 32760 ? save.folder : '',
      source: String((save && save.source) || 'Save folder').slice(0, 200),
      selected: !save || save.selected !== false,
    })).filter((save) => save.folder) : [];
    return {
      installPath,
      saves,
      provider: String(game.provider || '').slice(0, 200),
      name: String(game.name || '').slice(0, 300),
      id: String(game.id || '').slice(0, 100),
      installFolder: String(game.installFolder || '').slice(0, 300),
      steamAppsDir: String(game.steamAppsDir || '').slice(0, 32760),
      launcherFile: String(game.launcherFile || '').slice(0, 32760),
      size: Number(game.size) || 0,
    };
  });
}

function text(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function cleanPathList(value, max) {
  return Array.isArray(value) ? value.slice(0, max).map((item) => text(item, 32760).trim()).filter(Boolean) : [];
}

function isSameOrUnder(target, root) {
  const a = path.resolve(target).toLowerCase();
  const b = path.resolve(root).toLowerCase();
  return a === b || a.startsWith(b + path.sep);
}

function validateEmulators(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 500) throw new TypeError('Invalid emulator selection');
  return value.map((emulator) => {
    if (!emulator || typeof emulator !== 'object') throw new TypeError('Invalid emulator entry');
    const name = text(emulator.name, 300).trim();
    if (!name) throw new TypeError('An emulator has no name');
    const comps = Array.isArray(emulator.comps) ? emulator.comps.slice(0, 500).map((comp) => ({
      label: text(comp && comp.label, 300) || 'Files',
      folder: text(comp && comp.folder, 32760).trim(),
      exclude: Array.isArray(comp && comp.exclude) ? comp.exclude.slice(0, 200).map((name) => text(name, 200)).filter(Boolean) : [],
      selected: !comp || comp.selected !== false,
      size: Number(comp && comp.size) || 0,
    })).filter((comp) => comp.folder) : [];
    return {
      name,
      systems: text(emulator.systems, 300),
      exe: text(emulator.exe, 32760),
      programDir: text(emulator.programDir, 32760),
      size: Number(emulator.size) || 0,
      comps,
    };
  }).filter((emulator) => emulator.comps.length > 0);
}

function validateRoms(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50000) throw new TypeError('Invalid ROM selection');
  return value.map((rom) => {
    if (!rom || typeof rom !== 'object') throw new TypeError('Invalid ROM entry');
    const filePath = text(rom.path, 32760).trim();
    if (!filePath) throw new TypeError('A selected ROM has no path');
    const system = rom.system && typeof rom.system === 'object' ? rom.system : {};
    return {
      path: filePath,
      fileName: text(rom.fileName, 300),
      title: text(rom.title, 300),
      artTitle: text(rom.artTitle, 300),
      headerTitle: text(rom.headerTitle, 300),
      franchise: text(rom.franchise, 300) || 'Other',
      system: {
        id: text(system.id, 50),
        name: text(system.name, 200) || 'Other',
        libretro: text(system.libretro, 200),
      },
      size: Number(rom.size) || 0,
      totalSize: Number(rom.totalSize) || Number(rom.size) || 0,
      parts: cleanPathList(rom.parts, 100),
      saves: cleanPathList(rom.saves, 100),
    };
  });
}

function validateClips(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 2000) throw new TypeError('Invalid clip selection');
  return value.map((clip) => {
    if (!clip || typeof clip !== 'object') throw new TypeError('Invalid clip entry');
    const folder = text(clip.folder, 32760).trim();
    if (!folder) throw new TypeError('A selected clip folder has no path');
    return {
      name: text(clip.name, 300) || path.basename(folder),
      folder,
      videos: Number(clip.videos) || 0,
      images: Number(clip.images) || 0,
      size: Number(clip.size) || 0,
    };
  });
}

function validateArtRequest(value) {
  if (!value || typeof value !== 'object') return null;
  const type = text(value.type, 20);
  if (type === 'steam') {
    const id = text(value.id, 32);
    return /^[0-9]{1,20}$/.test(id) ? { type, id } : null;
  }
  if (type === 'search') {
    const name = text(value.name, 300).trim();
    return name ? { type, name } : null;
  }
  if (type === 'libretro') {
    const system = text(value.system, 200).trim();
    const title = text(value.title, 300).trim();
    return system && title ? { type, system, title } : null;
  }
  if (type === 'icon' || type === 'thumbnail') {
    const file = text(value.file, 32760).trim();
    return file ? { type, file } : null;
  }
  return null;
}

function libraryFolderKind(value) {
  return ['games', 'emulators', 'roms', 'clips'].includes(value) ? value : '';
}

async function migrateLegacyAppData() {
  const legacy = path.join(app.getPath('appData'), 'GameVault');
  const current = app.getPath('userData');
  try { await fs.access(legacy); } catch { return; }
  await fs.mkdir(current, { recursive: true });
  let entries = [];
  try { entries = await fs.readdir(legacy); } catch { return; }
  for (const name of entries) {
    const from = path.join(legacy, name);
    const to = path.join(current, name);
    try { await fs.access(to); continue; } catch { }
    try { await fs.rename(from, to); } catch { /* Leave conflicting/locked legacy data in place. */ }
  }
}

function registerIpc() {
  ipcMain.handle('husk:app:state', async (event) => {
    assertMainWindow(event);
    const saved = await settings.load();
    return { name: app.getName(), version: app.getVersion(), platform: process.platform, admin: await isElevated(), settings: saved };
  });

  ipcMain.handle('husk:app:isAdmin', async (event) => {
    assertMainWindow(event);
    return isElevated();
  });

  ipcMain.handle('husk:app:restartAdmin', async (event) => {
    assertMainWindow(event);
    const exe = app.isPackaged ? app.getPath('exe') : process.execPath;
    const args = app.isPackaged ? [] : [app.getAppPath()];
    const command = restartCommand(exe, args);
    await new Promise((resolve, reject) => {
      const child = spawn(command.file, command.args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.once('error', reject);
      child.once('spawn', () => { child.unref(); resolve(); });
    });
    appLog.add('Restarting Husk as administrator.');
    setTimeout(() => app.quit(), 500);
    return { ok: true };
  });

  ipcMain.handle('husk:drives:list', async (event) => {
    assertMainWindow(event);
    return listDrives();
  });

  ipcMain.handle('husk:backups:find', async (event) => {
    assertMainWindow(event);
    return findBackups();
  });

  ipcMain.handle('husk:library:scan', async (event, options) => {
    assertMainWindow(event);
    const force = !!(options && options.force);
    const saved = await settings.load();
    const drives = (await listDrives()).filter((drive) => drive.ready).map((drive) => drive.root);
    const signature = scoreDriveSignature(drives);
    const fingerprint = JSON.stringify({ scanner: scanVersion, folders: saved.folders, destination: saved.destination, drives: signature });
    if (!force) {
      const cached = await scanCache.load(fingerprint);
      if (cached) {
        updateScanWatchers(cached.watchPaths || []);
        return {
          games: cached.games || [], emulators: cached.emulators || [], roms: cached.roms || [], clips: cached.clips || [],
          notes: cached.notes || [], watchPaths: cached.watchPaths || [], steamRoot: cached.steamRoot || '',
          cached: true, scannedAt: cached.savedUtc,
        };
      }
    }

    const paths = defaultPaths();
    sendEvent({ event: 'scan-progress', stage: 'Scanning games, emulators, ROMs, and clips…' });
    let gameResult = { games: [], notes: [], watchPaths: [], steamRoot: '' };
    try { gameResult = await scanGames({ drives, paths, customFolders: saved.folders.games }); }
    catch (error) { gameResult = { games: [], notes: [`Game scan problem: ${error.message}`], watchPaths: [], steamRoot: '' }; }
    sendEvent({ event: 'scan-progress', stage: 'Scanning emulators…' });
    let emulators = [];
    try { emulators = await scanEmulators({ drives, paths, customFolders: saved.folders.emulators }); }
    catch (error) { gameResult.notes.push(`Emulator scan problem: ${error.message}`); }
    sendEvent({ event: 'scan-progress', stage: 'Scanning ROM folders…' });
    let roms = [];
    try { roms = await scanRoms({ drives, paths, customFolders: saved.folders.roms }); }
    catch (error) { gameResult.notes.push(`ROM scan problem: ${error.message}`); }
    sendEvent({ event: 'scan-progress', stage: 'Scanning clips and screenshots…' });
    let clips = [];
    try { clips = await scanClips({ paths, customFolders: saved.folders.clips }); }
    catch (error) { gameResult.notes.push(`Clip scan problem: ${error.message}`); }

    const result = { games: gameResult.games, emulators, roms, clips, notes: gameResult.notes, watchPaths: gameResult.watchPaths, steamRoot: gameResult.steamRoot };
    const savedCache = await scanCache.save(fingerprint, signature, result);
    updateScanWatchers(result.watchPaths);
    sendEvent({ event: 'scan-progress', stage: `Found ${result.games.length} game(s), ${emulators.length} emulator(s), ${roms.length} ROM(s), ${clips.length} clip group(s).`, done: true });
    return { ...result, cached: false, scannedAt: savedCache.savedUtc };
  });

  ipcMain.handle('husk:art:get', async (event, request) => {
    assertMainWindow(event);
    const clean = validateArtRequest(request);
    if (!clean) return null;
    const saved = await settings.load();
    return art.get(clean, { gridKey: saved.gridKey });
  });

  ipcMain.handle('husk:clips:files', async (event, folder) => {
    assertMainWindow(event);
    if (typeof folder !== 'string' || folder.length > 32760) throw new TypeError('Invalid clip folder');
    const found = await loadClipFiles(folder);
    for (const file of found) {
      mediaAllowlist.allow(file.path);
      mediaAllowlist.allowMany(file.audioTracks);
    }
    return found;
  });

  ipcMain.handle('husk:clips:audio', async (event, payload) => {
    assertMainWindow(event);
    const video = payload && typeof payload.video === 'string' ? payload.video : '';
    const sidecars = payload && Array.isArray(payload.sidecars)
      ? payload.sidecars.filter((value) => typeof value === 'string' && value.length <= 32760)
      : [];
    if (!video || video.length > 32760) throw new TypeError('Invalid clip');
    if (!mediaAllowlist.has(video)) throw new Error('Open the clip from the Clips page first.');
    const exe = findFfmpeg({ appDir: path.dirname(app.getPath('exe')), appData: app.getPath('appData') });
    if (!exe && sidecars.length === 0) {
      return { ok: false, ffmpeg: false, trackCount: 0, tracks: [], error: 'ffmpeg is not installed.' };
    }
    const prepared = await prepareAudioTracks({
      exe,
      video,
      sidecars,
      cacheDirectory: path.join(app.getPath('appData'), 'Husk', 'clip-audio-cache'),
    });
    const tracks = [];
    for (const track of prepared.tracks) {
      mediaAllowlist.allow(track.path);
      tracks.push({ url: mediaUrl(track.path), label: track.label, kind: track.kind, index: track.index });
    }
    return {
      ok: prepared.ok,
      ffmpeg: prepared.ffmpeg,
      trackCount: prepared.trackCount,
      tracks,
      error: prepared.error || '',
    };
  });

  ipcMain.handle('husk:ffmpeg:status', async (event) => {
    assertMainWindow(event);
    const found = findFfmpeg({ appDir: path.dirname(app.getPath('exe')), appData: app.getPath('appData') });
    return { found: !!found, path: found || '' };
  });

  ipcMain.handle('husk:ffmpeg:download', async (event) => {
    assertMainWindow(event);
    return downloadFfmpeg({
      appData: app.getPath('appData'),
      onProgress: (progress) => sendEvent({ event: 'ffmpeg-progress', ...progress }),
    });
  });

  ipcMain.handle('husk:clips:export', async (event, payload) => {
    assertMainWindow(event);
    const video = payload && typeof payload.video === 'string' ? payload.video : '';
    const sidecars = payload && Array.isArray(payload.sidecars)
      ? payload.sidecars.filter((value) => typeof value === 'string' && value.length <= 32760)
      : [];
    const mode = payload && payload.mode === 'frame' ? 'frame' : 'trim';
    if (!video || video.length > 32760) throw new TypeError('Invalid clip');
    if (!mediaAllowlist.has(video)) throw new Error('Open the clip from the Clips page first.');
    const exe = findFfmpeg({ appDir: path.dirname(app.getPath('exe')), appData: app.getPath('appData') });
    if (!exe) return { ok: false, cancelled: false, path: '', output: 'ffmpeg is not installed.' };

    if (mode === 'frame') {
      const position = Math.max(0, Number(payload.position) || 0);
      const destination = path.join(path.dirname(video), `${path.basename(video, path.extname(video))} frame ${position.toFixed(1)}s.png`);
      const result = await saveFrame(exe, { source: video, destination, position });
      return { ok: result.ok, cancelled: false, path: result.ok ? destination : '', output: result.output };
    }

    const start = Math.max(0, Number(payload.start) || 0);
    const end = Math.max(0, Number(payload.end) || 0);
    if (!(end > start)) return { ok: false, cancelled: false, path: '', output: 'Set IN and OUT first. OUT must be after IN.' };
    const baseName = `${path.basename(video, path.extname(video))} (trim).mp4`;
    const choice = await dialog.showSaveDialog(mainWindow, {
      title: 'Save trimmed clip',
      defaultPath: path.join(path.dirname(video), baseName),
      filters: [{ name: 'MP4 video', extensions: ['mp4'] }, { name: 'All files', extensions: ['*'] }],
    });
    if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true, path: '', output: '' };
    const volumes = Array.isArray(payload.volumes)
      ? payload.volumes.map((value) => Number(value)).filter((value) => Number.isFinite(value))
      : [];
    const mix = await prepareAudioMix({
      exe,
      video,
      sidecars,
      volumes,
      cacheDirectory: path.join(app.getPath('appData'), 'Husk', 'clip-audio-cache'),
    });
    const result = await exportTrim(exe, {
      source: video,
      destination: choice.filePath,
      start,
      length: end - start,
      mixPath: mix.mixPath || '',
      precise: payload.precise === true,
    });
    return { ok: result.ok, cancelled: false, path: result.ok ? choice.filePath : '', output: result.output };
  });

  ipcMain.handle('husk:path:size', async (event, target) => {
    assertMainWindow(event);
    if (typeof target !== 'string' || !target || target.length > 32760) throw new TypeError('Invalid folder');
    return measureTree(path.resolve(target));
  });

  ipcMain.handle('husk:folder:choose', async (event, options) => {
    assertMainWindow(event);
    const title = options && typeof options.title === 'string' ? options.title.slice(0, 300) : 'Choose a folder';
    const result = await dialog.showOpenDialog(mainWindow, { title, properties: ['openDirectory', 'createDirectory'] });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  ipcMain.handle('husk:folders:add', async (event, payload) => {
    assertMainWindow(event);
    const kind = libraryFolderKind(payload && payload.kind);
    const folder = payload && typeof payload.folder === 'string' ? payload.folder.trim() : '';
    if (!kind || !folder || folder.length > 32760) throw new TypeError('Invalid library folder');
    const saved = await settings.load();
    if (!saved.folders[kind].includes(folder)) saved.folders[kind].push(folder);
    await settings.save(saved);
    return saved.folders;
  });

  ipcMain.handle('husk:folders:remove', async (event, payload) => {
    assertMainWindow(event);
    const kind = libraryFolderKind(payload && payload.kind);
    const folder = payload && typeof payload.folder === 'string' ? payload.folder : '';
    if (!kind || !folder) throw new TypeError('Invalid library folder');
    const saved = await settings.load();
    saved.folders[kind] = saved.folders[kind].filter((value) => value !== folder);
    await settings.save(saved);
    return saved.folders;
  });

  ipcMain.handle('husk:backup:start', async (event, payload) => {
    assertMainWindow(event);
    if (backupJob) throw new Error('A backup is already running.');
    if (restoreJob) throw new Error('Wait for the restore to finish first.');
    const input = payload && typeof payload === 'object' ? payload : {};
    const saved = await settings.load();
    if (!saved.destination) throw new Error('Choose a backup destination first.');
    const games = validateGames(input.games);
    const emulators = validateEmulators(input.emulators);
    const roms = validateRoms(input.roms);
    const clips = validateClips(input.clips);
    if (games.length + emulators.length + roms.length + clips.length === 0) throw new Error('Select at least one game, emulator, ROM, or clip folder to back up.');
    const selectedSaves = new Set(Array.isArray(input.selectedSaves) ? input.selectedSaves.filter((key) => typeof key === 'string') : []);
    const job = createJobControl();
    backupJob = job;
    logLine(`Backup started: ${games.length} game(s), ${emulators.length} emulator(s), ${roms.length} ROM(s), ${clips.length} clip folder(s).`);
    sendEvent({ event: 'job-state', job: 'backup', running: true, paused: false });
    try {
      const result = await backupGames({
        destination: saved.destination,
        games,
        emulators,
        roms,
        clips,
        includeGame: input.includeGame !== false,
        includeSaves: input.includeSaves !== false,
        selectedSaves: selectedSaves.size ? selectedSaves : null,
        isCancelled: job.isCancelled,
        checkpoint: job.checkpoint,
        onProgress: (progress) => sendEvent({ event: 'backup-progress', ...progress, paused: job.paused }),
        onLog: (message) => { const line = logLine(String(message)); sendEvent({ event: 'backup-log', message: line }); },
      });
      if (!result.cancelled && result.ok > 0) {
        saved.lastBackup = new Date().toLocaleString('sv-SE').slice(0, 16);
        saved.lastInfo = `${result.ok} item(s)`;
        await settings.save(saved);
      }
      logLine(result.cancelled ? `Backup cancelled. ${result.ok} item(s) completed.` : `Backup finished. ${result.ok} item(s) copied.`);
      return result;
    } finally {
      backupJob = null;
      sendEvent({ event: 'job-state', job: 'backup', running: false, paused: false });
    }
  });

  ipcMain.handle('husk:backup:cancel', async (event) => {
    assertMainWindow(event);
    if (backupJob) { backupJob.cancel(); logLine('Backup cancelled by user.'); }
    return !!(backupJob && backupJob.cancelled);
  });

  ipcMain.handle('husk:backup:pause', async (event, value) => {
    assertMainWindow(event);
    if (!backupJob) return false;
    backupJob.setPaused(value !== false);
    logLine(backupJob.paused ? 'Backup paused.' : 'Backup resumed.');
    sendEvent({ event: 'job-state', job: 'backup', running: true, paused: backupJob.paused });
    return backupJob.paused;
  });

  ipcMain.handle('husk:backups:verify', async (event, directory) => {
    assertMainWindow(event);
    if (typeof directory !== 'string' || directory.length > 32760) throw new TypeError('Invalid backup path');
    return verifyBackup(directory, (progress) => {
      sendEvent({ event: 'verification-progress', directory, ...progress });
    });
  });

  ipcMain.handle('husk:backups:detail', async (event, directory) => {
    assertMainWindow(event);
    if (typeof directory !== 'string' || !directory.trim() || directory.length > 32760) throw new TypeError('Invalid backup path');
    return readBackupDetail(directory);
  });

  ipcMain.handle('husk:restore:start', async (event, payload) => {
    assertMainWindow(event);
    if (restoreJob) throw new Error('A restore is already running.');
    if (backupJob) throw new Error('Wait for the backup to finish first.');
    const input = payload && typeof payload === 'object' ? payload : {};
    const directories = Array.isArray(input.directories)
      ? input.directories.slice(0, 500).map((item) => text(item, 32760).trim()).filter(Boolean)
      : [];
    if (directories.length === 0) throw new Error('Select at least one backup to restore.');
    const custom = input.custom === true;
    const customDir = text(input.customDir, 32760).trim();
    if (custom && !customDir) throw new Error('Pick the folder to restore into, or choose "Put everything back where it was".');
    const includePrimary = input.includePrimary !== false;
    const includeData = input.includeData !== false;
    if (!includePrimary && !includeData) throw new Error('Choose game files, save data, or both.');
    const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '');
    const documents = app.getPath('documents');
    const job = createJobControl();
    restoreJob = job;
    logLine(`Restore started: ${directories.length} backup(s).`);
    sendEvent({ event: 'job-state', job: 'restore', running: true, paused: false });
    try {
      const currentSteam = await findSteamRoot();
      const result = await restoreBackups({
        directories,
        custom,
        customDir,
        includePrimary,
        includeData,
        safety: input.safety !== false,
        safetyRoot: path.join(documents, 'Husk Restore Safety', stamp),
        documents,
        currentSteam: currentSteam || '',
        isCancelled: job.isCancelled,
        checkpoint: job.checkpoint,
        onProgress: (progress) => sendEvent({ event: 'restore-progress', ...progress, paused: job.paused }),
        onLog: (message) => { const line = logLine(String(message)); sendEvent({ event: 'restore-log', message: line }); },
      });
      logLine(result.cancelled ? `Restore cancelled. ${result.ok} item(s) completed.` : `Restore finished. ${result.ok} item(s) restored.`);
      return result;
    } finally {
      restoreJob = null;
      sendEvent({ event: 'job-state', job: 'restore', running: false, paused: false });
    }
  });

  ipcMain.handle('husk:restore:cancel', async (event) => {
    assertMainWindow(event);
    if (restoreJob) { restoreJob.cancel(); logLine('Restore cancelled by user.'); }
    return !!(restoreJob && restoreJob.cancelled);
  });

  ipcMain.handle('husk:restore:pause', async (event, value) => {
    assertMainWindow(event);
    if (!restoreJob) return false;
    restoreJob.setPaused(value !== false);
    logLine(restoreJob.paused ? 'Restore paused.' : 'Restore resumed.');
    sendEvent({ event: 'job-state', job: 'restore', running: true, paused: restoreJob.paused });
    return restoreJob.paused;
  });

  ipcMain.handle('husk:destination:choose', async (event) => {
    assertMainWindow(event);
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose where Husk stores backups',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  ipcMain.handle('husk:destination:set', async (event, value) => {
    assertMainWindow(event);
    if (typeof value !== 'string' || value.length > 32760) throw new TypeError('Invalid destination path');
    const saved = await settings.load();
    saved.destination = value.trim();
    await settings.save(saved);
    return saved.destination;
  });

  ipcMain.handle('husk:path:open', async (event, value) => {
    assertMainWindow(event);
    if (typeof value !== 'string' || value.length > 32760) throw new TypeError('Invalid path');
    return shell.openPath(path.resolve(value));
  });

  ipcMain.handle('husk:path:reveal', async (event, value) => {
    assertMainWindow(event);
    if (typeof value !== 'string' || value.length > 32760) throw new TypeError('Invalid path');
    shell.showItemInFolder(path.resolve(value));
  });

  ipcMain.handle('husk:log:get', async (event) => {
    assertMainWindow(event);
    return { lines: appLog.tail(400), path: appLog.filePath() };
  });

  ipcMain.handle('husk:log:clear', async (event) => {
    assertMainWindow(event);
    appLog.clear();
    logLine('Activity log cleared.');
    return { lines: appLog.tail(400), path: appLog.filePath() };
  });

  ipcMain.handle('husk:settings:saveKey', async (event, key) => {
    assertMainWindow(event);
    const saved = await settings.load();
    saved.gridKey = typeof key === 'string' ? key.trim().slice(0, 200) : '';
    await settings.save(saved);
    logLine(saved.gridKey ? 'SteamGridDB key saved.' : 'SteamGridDB key cleared.');
    return saved;
  });

  ipcMain.handle('husk:settings:clearArt', async (event) => {
    assertMainWindow(event);
    const dir = artDirectory(app.getPath('appData'));
    let removed = 0;
    try {
      for (const name of await fs.readdir(dir)) {
        await fs.rm(path.join(dir, name), { force: true, recursive: true });
        removed++;
      }
    } catch { /* no art dir */ }
    logLine(`Cleared cached art (${removed} item(s)).`);
    return { removed };
  });

  ipcMain.handle('husk:settings:openData', async (event) => {
    assertMainWindow(event);
    return shell.openPath(app.getPath('userData'));
  });

  ipcMain.handle('husk:clips:delete', async (event, payload) => {
    assertMainWindow(event);
    if (restoreJob || backupJob) throw new Error('Wait for the current job to finish before deleting clips.');
    const folder = typeof (payload && payload.folder) === 'string' ? payload.folder : '';
    const file = typeof (payload && payload.file) === 'string' ? payload.file : '';
    if (!folder || !file) throw new TypeError('Invalid clip delete request');
    const folderResolved = path.resolve(folder);
    const fileResolved = path.resolve(file);
    if (!isSameOrUnder(fileResolved, folderResolved)) throw new Error('That clip is not inside the selected folder.');
    const ext = path.extname(fileResolved).toLowerCase();
    const allowed = new Set(['.mp4','.mkv','.avi','.mov','.wmv','.webm','.m4v','.ts','.m2ts','.png','.jpg','.jpeg','.bmp','.gif','.webp']);
    if (!allowed.has(ext)) throw new Error('Only clip/image files can be deleted.');
    const sidecars = [];
    for (const suffix of ['.json', '.txt']) {
      const sidecar = fileResolved + suffix;
      try { await fs.access(sidecar); sidecars.push(sidecar); } catch { }
    }
    await shell.trashItem(fileResolved);
    for (const sidecar of sidecars) { try { await shell.trashItem(sidecar); } catch { /* sidecar may be gone */ } }
    logLine(`Moved clip to Recycle Bin: ${path.basename(fileResolved)}`);
    return { ok: true, deleted: [fileResolved, ...sidecars] };
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#141312',
    title: 'Husk',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.HUSK_DEV_SERVER_URL;
    try { if (devUrl && new URL(url).origin === new URL(devUrl).origin) return; } catch { }
    if (url.startsWith('file:') && url.toLowerCase().includes('/out/index.html')) return;
    event.preventDefault();
    if (url.startsWith('https://')) shell.openExternal(url);
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  const devUrl = process.env.HUSK_DEV_SERVER_URL;
  if (devUrl) await mainWindow.loadURL(devUrl);
  else await mainWindow.loadFile(path.join(app.getAppPath(), 'out', 'index.html'));
}

app.whenReady().then(async () => {
  await migrateLegacyAppData();
  protocol.handle('husk-media', createMediaHandler((target) => mediaAllowlist.has(target)));
  registerIpc();
  await settings.load();
  await createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}).catch((error) => {
  dialog.showErrorBox('Husk failed to start', error && error.message ? error.message : String(error));
  app.quit();
});

app.on('window-all-closed', () => { disposeScanWatchers(); if (process.platform !== 'darwin') app.quit(); });
