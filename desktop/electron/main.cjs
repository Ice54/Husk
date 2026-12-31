const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { app, BrowserWindow, dialog, ipcMain, nativeImage, protocol, shell, Menu } = require('electron');
const { createSettingsStore } = require('./services/settings.cjs');
const { isHuskTheme } = require('./services/suite-theme.cjs');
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
const { readBackupDetail, restoreBackups, planRestore } = require('./services/restore.cjs');
const { defaultRetention, sanitizeRetention, listItemVersions, setVersionPinned, deleteVersion, isHistoryVersion } = require('./services/retention.cjs');
const { buildErrorBundle, githubIssueUrl, saveErrorBundle, sanitizeText, readLogTail } = require('./services/error-report.cjs');
const { createMediaHandler, createMediaAllowlist, mediaUrl } = require('./services/media.cjs');
const { findFfmpeg, prepareAudioMix, prepareAudioTracks, downloadFfmpeg, exportTrim, saveFrame } = require('./services/ffmpeg.cjs');
const { createJobControl } = require('./services/job-control.cjs');
const { createAppLog } = require('./services/app-log.cjs');
const { isElevated, restartElevated } = require('./services/windows-admin.cjs');
const { createNotificationsStore } = require('./services/notifications.cjs');
const { createScheduleState, libraryItems, selectDue, sanitizeSchedule, applyScheduledTask } = require('./services/scheduler.cjs');
const { checkForUpdates } = require('./services/updates.cjs');
const { createLibrarySeen } = require('./services/library-seen.cjs');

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
const notifications = createNotificationsStore(app.getPath('userData'));
const scheduleState = createScheduleState(app.getPath('userData'));
const librarySeen = createLibrarySeen(app.getPath('userData'));
let scheduleTimer = null;
let scheduledRunPromise = null;
let lastTaskResult = { ok: true, error: '' };
const headlessScheduled = process.argv.includes('--scheduled-backup');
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

// Packaged smoke tests can set this env var to record external URLs without
// launching the user's browser. Normal runs always call shell.openExternal.
async function openExternalUrl(url) {
  const testLog = String(process.env.HUSK_SMOKE_OPEN_EXTERNAL_LOG || '').trim();
  if (testLog) {
    await fs.appendFile(testLog, `${JSON.stringify({ url })}\n`, 'utf8');
    return;
  }
  await shell.openExternal(url);
}

async function notify(payload) {
  const entry = await notifications.add(payload);
  if (!headlessScheduled) sendEvent({ event: 'notification', notification: entry });
  return entry;
}

function isAccessDenied(error) {
  const code = error && error.code ? String(error.code) : '';
  const message = String((error && error.message) || error || '');
  return ['EACCES', 'EPERM', 'EROFS'].includes(code) || /EACCES|EPERM|access is denied|permission denied/i.test(message);
}

function appExeArgs() {
  return {
    exe: app.isPackaged ? app.getPath('exe') : process.execPath,
    args: app.isPackaged ? [] : [app.getAppPath()],
  };
}

async function syncScheduledTask(saved) {
  const shouldRegister = !!(saved.schedule && saved.schedule.enabled && saved.schedule.runWhenClosed);
  const { exe, args } = appExeArgs();
  const result = await applyScheduledTask({
    enabled: shouldRegister,
    exe,
    args,
    time: (saved.schedule && saved.schedule.time) || '02:00',
  });
  lastTaskResult = { ok: !!result.ok, error: result.error || '' };
  if (shouldRegister && !result.ok) logLine(`Could not register the Windows scheduled backup task: ${result.error}`);
  return result;
}

async function trackLibraryItems(result) {
  try {
    const items = libraryItems(result);
    const update = await librarySeen.update(items);
    if (update.firstScan || update.added.length === 0) return;
    const names = update.added.slice(0, 3).map((item) => item.detail ? `${item.name} (${item.detail})` : item.name);
    const extra = update.added.length > names.length ? ` and ${update.added.length - names.length} more` : '';
    await notify({
      kind: 'library',
      title: update.added.length === 1 ? 'New library item detected' : `${update.added.length} new library items detected`,
      message: `${names.join(', ')}${extra}. Open Library to review and back up.`,
      action: 'open-library',
      actionLabel: 'Open Library',
    });
  } catch { /* seen tracking must never break scanning */ }
}

const APP_PAGES = ['home', 'library', 'backups', 'activity', 'settings'];
const LEGACY_PAGE_MAP = { clips: 'library', backup: 'backups', restore: 'backups' };

function normalizePage(value) {
  if (APP_PAGES.includes(value)) return value;
  if (LEGACY_PAGE_MAP[value]) return LEGACY_PAGE_MAP[value];
  return '';
}

function sanitizePreferences(input, previous) {
  const prev = previous && typeof previous === 'object' ? previous : {};
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const bool = (key, fallback) => (typeof source[key] === 'boolean' ? source[key] : (typeof prev[key] === 'boolean' ? prev[key] : fallback));
  const startup = source.startupPage === 'remember'
    ? 'remember'
    : (normalizePage(source.startupPage) || (prev.startupPage === 'remember' ? 'remember' : (normalizePage(prev.startupPage) || 'home')));
  const themeChosen = Object.prototype.hasOwnProperty.call(source, 'theme') && isHuskTheme(source.theme);
  const previousTheme = isHuskTheme(prev.theme) ? prev.theme : 'dark';
  const theme = themeChosen ? source.theme : previousTheme;
  const themeSource = themeChosen
    ? 'user'
    : (['default', 'user', 'suite'].includes(prev.themeSource) ? prev.themeSource : 'default');
  return {
    theme,
    themeSource,
    startupPage: startup,
    lastPage: normalizePage(source.lastPage) || normalizePage(prev.lastPage) || 'home',
    backupIncludeGame: bool('backupIncludeGame', true),
    backupIncludeSaves: bool('backupIncludeSaves', true),
    backupDeepVerify: bool('backupDeepVerify', false),
    restoreSafety: bool('restoreSafety', true),
    confirmRestore: bool('confirmRestore', true),
    autoCheckUpdates: bool('autoCheckUpdates', true),
  };
}

async function notifyAdminNeeded(error) {
  const message = String((error && error.message) || error || 'Windows denied access to a protected location.');
  return notify({
    kind: 'admin',
    title: 'Administrator permission needed',
    message: `${message} Husk needs administrator rights only for protected folders such as Program Files, ProgramData (Epic manifests), or game/save folders with restrictive permissions.`,
    action: 'restart-admin',
    actionLabel: 'Restart as administrator',
  });
}

async function notifyJobOutcome(kind, result, details) {
  const label = kind === 'backup' ? 'Backup' : 'Restore';
  if (result.cancelled) {
    await notify({
      kind: 'job',
      title: `${label} cancelled`,
      message: `${result.ok} item(s) completed before it was cancelled.`,
    });
    return;
  }
  if (result.problems && result.problems.length > 0) {
    await notify({
      kind: 'job',
      title: `${label} finished with problems`,
      message: `${result.ok} item(s) finished, ${result.problems.length} had problems: ${result.problems.slice(0, 5).join(', ')}${result.problems.length > 5 ? '…' : ''}`,
    });
    return;
  }
  await notify({
    kind: 'job',
    title: `${label} complete`,
    message: details || `${result.ok} item(s) done.`,
    action: kind === 'backup' ? 'open-restore' : '',
    actionLabel: kind === 'backup' ? 'Open Restore' : '',
  });
}

async function runAutoUpdateCheck(manual) {
  const result = await checkForUpdates({ currentVersion: app.getVersion() });
  if (result.ok && result.updateAvailable) {
    const exists = await notifications.has('update', (entry) => entry.meta && entry.meta.version === result.latestVersion);
    if (!exists) {
      await notify({
        kind: 'update',
        title: `Husk ${result.latestVersion} is available`,
        message: `You are running ${result.currentVersion}. Open Settings → System to view the release.`,
        action: 'open-settings',
        actionLabel: 'Open Settings',
        meta: { version: result.latestVersion, url: result.releaseUrl },
      });
    }
  } else if (!manual && result.ok) {
    // Silent background check: nothing to announce.
  }
  if (manual) logLine(result.ok ? `Update check: ${result.updateAvailable ? `version ${result.latestVersion} is available` : 'Husk is up to date'}.` : `Update check failed: ${result.error}`);
  return result;
}

async function scanLibraryInternal(force) {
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
  if (!headlessScheduled) sendEvent({ event: 'scan-progress', stage: 'Scanning games, emulators, ROMs, and clips…' });
  let gameResult = { games: [], notes: [], watchPaths: [], steamRoot: '' };
  try { gameResult = await scanGames({ drives, paths, customFolders: saved.folders.games }); }
  catch (error) { gameResult = { games: [], notes: [`Game scan problem: ${error.message}`], watchPaths: [], steamRoot: '' }; }
  if (!headlessScheduled) sendEvent({ event: 'scan-progress', stage: 'Scanning emulators…' });
  let emulators = [];
  try { emulators = await scanEmulators({ drives, paths, customFolders: saved.folders.emulators }); }
  catch (error) { gameResult.notes.push(`Emulator scan problem: ${error.message}`); }
  if (!headlessScheduled) sendEvent({ event: 'scan-progress', stage: 'Scanning ROM folders…' });
  let roms = [];
  try { roms = await scanRoms({ drives, paths, customFolders: saved.folders.roms }); }
  catch (error) { gameResult.notes.push(`ROM scan problem: ${error.message}`); }
  if (!headlessScheduled) sendEvent({ event: 'scan-progress', stage: 'Scanning clips and screenshots…' });
  let clips = [];
  try { clips = await scanClips({ paths, customFolders: saved.folders.clips }); }
  catch (error) { gameResult.notes.push(`Clip scan problem: ${error.message}`); }

  const result = { games: gameResult.games, emulators, roms, clips, notes: gameResult.notes, watchPaths: gameResult.watchPaths, steamRoot: gameResult.steamRoot };
  const savedCache = await scanCache.save(fingerprint, signature, result);
  updateScanWatchers(result.watchPaths);
  if (!headlessScheduled) sendEvent({ event: 'scan-progress', stage: `Found ${result.games.length} game(s), ${emulators.length} emulator(s), ${roms.length} ROM(s), ${clips.length} clip group(s).`, done: true });
  await trackLibraryItems(result);
  return { ...result, cached: false, scannedAt: savedCache.savedUtc };
}

async function runScheduledBackups(trigger) {
  if (scheduledRunPromise) return scheduledRunPromise;
  scheduledRunPromise = (async () => {
    const saved = await settings.load();
    const schedule = saved.schedule;
    const empty = { ran: false, due: 0, ok: 0, problems: [], cancelled: false, message: '' };
    if (!schedule || !schedule.enabled) return { ...empty, message: 'Automatic backups are turned off.' };
    if (!saved.destination) {
      logLine('Scheduled backup skipped: no destination set.');
      await notify({ kind: 'schedule', title: 'Automatic backup skipped', message: 'No backup destination is set. Choose a destination on Home; the next check will retry.' });
      return { ...empty, message: 'No backup destination is set.' };
    }
    if (backupJob || restoreJob) return { ...empty, message: 'Another backup or restore job is already running.' };
    try { await fs.mkdir(saved.destination, { recursive: true }); }
    catch (error) {
      logLine(`Scheduled backup interrupted: destination unavailable (${error.message}).`);
      await notify({ kind: 'schedule', title: 'Automatic backup interrupted', message: `The destination ${saved.destination} is not available. Existing backups are untouched; Husk will retry.` });
      return { ...empty, message: `Destination unavailable: ${error.message}` };
    }

    let scan;
    try { scan = await scanLibraryInternal(false); }
    catch (error) {
      logLine(`Scheduled backup interrupted during scan: ${error.message}`);
      await notify({ kind: 'schedule', title: 'Automatic backup interrupted', message: `Could not scan the library: ${error.message}` });
      return { ...empty, message: error.message };
    }
    const state = await scheduleState.load();
    const due = selectDue(scan, schedule, state, new Date());
    if (due.due === 0) {
      logLine(`Scheduled backup check (${trigger}): nothing due.`);
      return { ...empty, message: 'Nothing is due yet.' };
    }
    const job = createJobControl();
    backupJob = job;
    logLine(`Scheduled backup started (${trigger}): ${due.due} item(s) due.`);
    sendEvent({ event: 'job-state', job: 'backup', running: true, paused: false });
    let accessIssue = '';
    try {
      const result = await backupGames({
        destination: saved.destination,
        games: due.games,
        emulators: due.emulators,
        roms: due.roms,
        clips: due.clips,
        includeGame: saved.preferences ? saved.preferences.backupIncludeGame !== false : true,
        includeSaves: saved.preferences ? saved.preferences.backupIncludeSaves !== false : true,
        retention: saved.retention || defaultRetention(),
        deepVerify: saved.preferences ? saved.preferences.backupDeepVerify === true : false,
        isCancelled: job.isCancelled,
        checkpoint: job.checkpoint,
        onProgress: (progress) => { if (!headlessScheduled) sendEvent({ event: 'backup-progress', ...progress, paused: job.paused }); },
        onLog: (message) => {
          if (!accessIssue && isAccessDenied(message)) accessIssue = String(message);
          const line = logLine(String(message));
          if (!headlessScheduled) sendEvent({ event: 'backup-log', message: line });
        },
      });
      if (!result.cancelled) {
        const next = await scheduleState.load();
        const nowIso = new Date().toISOString();
        for (const key of due.dueKeys) next.lastRun[key] = nowIso;
        next.lastScheduleRun = nowIso;
        await scheduleState.save(next);
      }
      if (result.ok > 0) {
        saved.lastBackup = new Date().toLocaleString('sv-SE').slice(0, 16);
        saved.lastInfo = `${result.ok} item(s)`;
        await settings.save(saved);
      }
      logLine(result.cancelled ? `Scheduled backup cancelled. ${result.ok} item(s) completed.` : `Scheduled backup finished. ${result.ok} item(s) copied.`);
      if (accessIssue) await notifyAdminNeeded({ message: accessIssue });
      else await notifyJobOutcome('backup', result, `Scheduled backup copied ${result.ok} item(s) to ${result.vault}.`);
      return { ran: true, due: due.due, ok: result.ok, problems: result.problems, cancelled: result.cancelled, message: result.cancelled ? 'Cancelled.' : `Backed up ${result.ok} item(s).` };
    } catch (error) {
      logLine(`Scheduled backup interrupted: ${error.message}`);
      if (isAccessDenied(error)) await notifyAdminNeeded(error);
      else await notify({ kind: 'schedule', title: 'Automatic backup interrupted', message: error.message || 'The scheduled backup did not finish. Existing backups are untouched.' });
      return { ...empty, ran: true, due: due.due, problems: [error.message || String(error)], message: error.message || String(error) };
    } finally {
      backupJob = null;
      sendEvent({ event: 'job-state', job: 'backup', running: false, paused: false });
    }
  })();
  try { return await scheduledRunPromise; }
  finally { scheduledRunPromise = null; }
}

function startScheduleTimer(saved) {
  if (scheduleTimer) { clearInterval(scheduleTimer); scheduleTimer = null; }
  if (headlessScheduled || !saved || !saved.schedule || !saved.schedule.enabled) return;
  scheduleTimer = setInterval(() => { void runScheduledBackups('app').catch(() => {}); }, 15 * 60 * 1000);
  setTimeout(() => { void runScheduledBackups('app').catch(() => {}); }, 5000);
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

function validateRestorePayload(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const custom = source.custom === true;
  const customDir = text(source.customDir, 32760).trim();
  if (custom && !customDir) throw new Error('Pick the folder to restore into, or choose "Put everything back where it was".');
  if (custom && !path.isAbsolute(customDir)) throw new Error('The restore folder must be an absolute path.');
  const includePrimary = source.includePrimary !== false;
  const includeData = source.includeData !== false;
  const hasSelections = Array.isArray(source.selections) && source.selections.length > 0;
  if (!hasSelections && !includePrimary && !includeData) throw new Error('Choose game files, save data, or both.');
  const rawSelections = Array.isArray(source.selections) ? source.selections.slice(0, 500) : [];
  const selections = rawSelections.map((entry, index) => {
    if (!entry || typeof entry !== 'object') throw new TypeError(`Invalid restore selection ${index + 1}`);
    const root = text(entry.root || entry.directory, 32760).trim();
    const version = text(entry.version || root, 32760).trim();
    if (!root || !version) throw new TypeError(`Restore selection ${index + 1} has no backup folder`);
    const components = Array.isArray(entry.components)
      ? entry.components.filter((value) => typeof value === 'string' && value.length > 0 && value.length <= 300).slice(0, 500)
      : null;
    const versionOverrides = {};
    if (entry.versionOverrides && typeof entry.versionOverrides === 'object' && !Array.isArray(entry.versionOverrides)) {
      for (const [id, value] of Object.entries(entry.versionOverrides).slice(0, 200)) {
        if (typeof id === 'string' && id && typeof value === 'string' && value.trim()) {
          versionOverrides[text(id, 300)] = text(value.trim(), 32760);
        }
      }
    }
    const selectionCustom = text(entry.customDir, 32760).trim();
    return {
      root,
      version,
      components,
      versionOverrides,
      includePrimary: entry.includePrimary !== false,
      includeData: entry.includeData !== false,
      customDir: selectionCustom && path.isAbsolute(selectionCustom) ? selectionCustom : customDir,
    };
  });
  const directories = Array.isArray(source.directories)
    ? source.directories.map((item) => text(item, 32760).trim()).filter(Boolean).slice(0, 500)
    : [];
  if (selections.length === 0 && directories.length === 0) throw new Error('Select at least one backup to restore.');
  return {
    selections: selections.length ? selections : undefined,
    directories: selections.length ? undefined : directories,
    custom,
    customDir,
    includePrimary,
    includeData,
    safety: source.safety !== false,
    conflictMode: source.conflictMode === 'replace' ? 'replace' : 'merge',
    clipCustom: source.clipCustom === true,
    deleteAfterRestore: source.deleteAfterRestore === true,
  };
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

async function buildErrorReportBundle(payload) {
  const input = payload && typeof payload === 'object' ? payload : {};
  const saved = await settings.load();
  const admin = await isElevated();
  const ffmpeg = findFfmpeg({ appDir: path.dirname(app.getPath('exe')), appData: app.getPath('appData') });
  const includeLogs = input.includeLogs !== false;
  const includeScreenshot = input.includeScreenshot === true;
  let logLines = await readLogTail(appLog.filePath());
  if (!logLines.length) logLines = appLog.tail(1000);
  let screenshot = null;
  if (includeScreenshot && mainWindow && !mainWindow.isDestroyed()) {
    try {
      const image = await mainWindow.webContents.capturePage();
      if (image && !image.isEmpty()) screenshot = image.toPNG();
    } catch { /* screenshot is optional */ }
  }
  return buildErrorBundle({
    appName: app.getName(),
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    chromeVersion: process.versions.chrome,
    nodeVersion: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    locale: app.getLocale ? app.getLocale() : '',
    packaged: app.isPackaged,
    admin,
    ffmpegFound: !!ffmpeg,
    destinationSet: !!saved.destination,
    schedule: saved.schedule,
    retention: saved.retention,
    taskOk: lastTaskResult.ok,
    deepVerify: saved.preferences ? saved.preferences.backupDeepVerify === true : false,
    preferences: saved.preferences || {},
    folders: saved.folders || {},
    logLines,
    includeLogs,
    includeScreenshot,
    screenshot,
    username: process.env.USERNAME,
    profile: app.getPath('home'),
    appData: app.getPath('appData'),
    secrets: saved.gridKey ? [saved.gridKey] : [],
  });
}

async function buildErrorReportPayload(payload) {
  const bundle = await buildErrorReportBundle(payload);
  return {
    report: bundle.report,
    issueBody: bundle.issueBody,
    title: bundle.title,
    githubUrl: bundle.githubUrl,
    includeLogs: bundle.includeLogs,
    includeScreenshot: bundle.includeScreenshot,
    bundle: {
      filename: bundle.filename,
      entries: bundle.entries,
      logLines: bundle.logLines,
      logBytes: bundle.logBytes,
    },
  };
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
    const { exe, args } = appExeArgs();
    // Release the single-instance lock before UAC so the elevated copy can start.
    try { if (typeof app.releaseSingleInstanceLock === 'function') app.releaseSingleInstanceLock(); } catch { }
    const result = await restartElevated({ execPath: exe, args });
    if (result.ok) {
      logLine('Restarting Husk as administrator.');
      setTimeout(() => app.quit(), 350);
      return { ok: true, error: '' };
    }
    // Cancelled or failed: keep this instance alive and re-acquire the lock.
    try { app.requestSingleInstanceLock(); } catch { }
    logLine(`Restart as administrator was not completed: ${result.error}`);
    return { ok: false, error: result.error };
  });

  ipcMain.handle('husk:window:minimize', async (event) => {
    assertMainWindow(event);
    if (mainWindow) mainWindow.minimize();
    return true;
  });

  ipcMain.handle('husk:window:toggleMaximize', async (event) => {
    assertMainWindow(event);
    if (!mainWindow) return { maximized: false };
    if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
    return { maximized: mainWindow.isMaximized() };
  });

  ipcMain.handle('husk:window:close', async (event) => {
    assertMainWindow(event);
    if (mainWindow) mainWindow.close();
    return true;
  });

  ipcMain.handle('husk:window:state', async (event) => {
    assertMainWindow(event);
    return { maximized: !!(mainWindow && mainWindow.isMaximized()) };
  });

  ipcMain.handle('husk:notifications:list', async (event) => {
    assertMainWindow(event);
    return notifications.list();
  });

  ipcMain.handle('husk:notifications:markRead', async (event, id) => {
    assertMainWindow(event);
    return notifications.markRead(String(id || ''));
  });

  ipcMain.handle('husk:notifications:markAllRead', async (event) => {
    assertMainWindow(event);
    return notifications.markAllRead();
  });

  ipcMain.handle('husk:notifications:clear', async (event) => {
    assertMainWindow(event);
    return notifications.clear();
  });

  ipcMain.handle('husk:settings:updatePreferences', async (event, patch) => {
    assertMainWindow(event);
    const saved = await settings.load();
    saved.preferences = sanitizePreferences(patch, saved.preferences);
    await settings.save(saved);
    return saved;
  });

  ipcMain.handle('husk:settings:updateRetention', async (event, patch) => {
    assertMainWindow(event);
    const saved = await settings.load();
    saved.retention = sanitizeRetention(patch, saved.retention);
    await settings.save(saved);
    logLine(saved.retention.mode === 'all'
      ? 'Version retention set to keep all versions.'
      : `Version retention set to keep the latest ${saved.retention.keep} version(s) per item.`);
    return saved;
  });

  ipcMain.handle('husk:errorReport:preview', async (event, payload) => {
    assertMainWindow(event);
    return buildErrorReportPayload(payload);
  });

  ipcMain.handle('husk:errorReport:save', async (event, payload) => {
    assertMainWindow(event);
    const built = await buildErrorReportBundle(payload);
    const saved = await saveErrorBundle(app.getPath('appData'), built);
    logLine(`Saved diagnostics bundle locally: ${saved.path}`);
    return saved;
  });

  ipcMain.handle('husk:errorReport:openIssue', async (event, payload) => {
    assertMainWindow(event);
    const title = text(payload && payload.title, 140) || 'Problem report from Husk';
    const body = sanitizeText(text(payload && payload.body, 7000));
    const url = githubIssueUrl(body, title);
    await openExternalUrl(url);
    return true;
  });

  ipcMain.handle('husk:schedule:get', async (event) => {
    assertMainWindow(event);
    const saved = await settings.load();
    const state = await scheduleState.load();
    let items = [];
    try { items = libraryItems(await scanLibraryInternal(false)); } catch { items = []; }
    return { schedule: saved.schedule, state, items, task: lastTaskResult };
  });

  ipcMain.handle('husk:schedule:save', async (event, payload) => {
    assertMainWindow(event);
    const saved = await settings.load();
    const input = payload && typeof payload === 'object' && payload.schedule ? payload.schedule : payload;
    const schedule = sanitizeSchedule(input, saved.schedule);
    if (schedule.enabled && !schedule.createdAt) schedule.createdAt = new Date().toISOString();
    if (!schedule.enabled) schedule.createdAt = '';
    saved.schedule = schedule;
    await settings.save(saved);
    const task = await syncScheduledTask(saved);
    startScheduleTimer(saved);
    logLine(schedule.enabled ? 'Automatic backups enabled.' : 'Automatic backups disabled.');
    return { schedule, state: await scheduleState.load(), task };
  });

  ipcMain.handle('husk:schedule:runNow', async (event) => {
    assertMainWindow(event);
    return runScheduledBackups('manual');
  });

  ipcMain.handle('husk:updates:check', async (event) => {
    assertMainWindow(event);
    return runAutoUpdateCheck(true);
  });

  ipcMain.handle('husk:updates:openRelease', async (event, url) => {
    assertMainWindow(event);
    const target = typeof url === 'string' && /^https:\/\/github\.com\/Ice54\/Husk(\/|$)/i.test(url) ? url : 'https://github.com/Ice54/Husk/releases';
    await shell.openExternal(target);
    return true;
  });

  ipcMain.handle('husk:drives:list', async (event) => {
    assertMainWindow(event);
    return listDrives();
  });

  ipcMain.handle('husk:backups:find', async (event) => {
    assertMainWindow(event);
    return findBackups();
  });

  ipcMain.handle('husk:backups:versions', async (event, itemRoot) => {
    assertMainWindow(event);
    if (typeof itemRoot !== 'string' || !itemRoot.trim() || itemRoot.length > 32760) throw new TypeError('Invalid backup path');
    return listItemVersions(path.resolve(itemRoot));
  });

  ipcMain.handle('husk:backups:pinVersion', async (event, payload) => {
    assertMainWindow(event);
    const directory = text(payload && payload.directory, 32760).trim();
    if (!directory || !path.isAbsolute(directory)) throw new TypeError('Invalid backup version path');
    const result = await setVersionPinned(directory, payload && payload.pinned === true);
    logLine(`${result.pinned ? 'Pinned' : 'Unpinned'} backup version ${result.versionId}.`);
    return result;
  });

  ipcMain.handle('husk:backups:deleteVersion', async (event, payload) => {
    assertMainWindow(event);
    if (backupJob || restoreJob) throw new Error('Wait for the current backup or restore to finish before removing old versions.');
    const itemRoot = text(payload && payload.itemRoot, 32760).trim();
    const versionDirectory = text(payload && payload.versionDirectory, 32760).trim();
    if (!itemRoot || !versionDirectory || !path.isAbsolute(itemRoot) || !path.isAbsolute(versionDirectory)) throw new TypeError('Invalid backup version path');
    if (!isHistoryVersion(itemRoot, versionDirectory)) throw new Error('Only older saved versions can be deleted. The current version is kept.');
    await deleteVersion(itemRoot, versionDirectory);
    logLine('Removed an older backup version.');
    return { ok: true };
  });

  ipcMain.handle('husk:library:scan', async (event, options) => {
    assertMainWindow(event);
    const force = !!(options && options.force);
    return scanLibraryInternal(force);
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
    let accessIssue = '';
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
        retention: saved.retention || defaultRetention(),
        deepVerify: input.deepVerify === true || (input.deepVerify === undefined && saved.preferences?.backupDeepVerify === true),
        isCancelled: job.isCancelled,
        checkpoint: job.checkpoint,
        onProgress: (progress) => sendEvent({ event: 'backup-progress', ...progress, paused: job.paused }),
        onLog: (message) => {
          if (!accessIssue && isAccessDenied(message)) accessIssue = String(message);
          const line = logLine(String(message));
          sendEvent({ event: 'backup-log', message: line });
        },
      });
      if (!result.cancelled && result.ok > 0) {
        saved.lastBackup = new Date().toLocaleString('sv-SE').slice(0, 16);
        saved.lastInfo = `${result.ok} item(s)`;
        await settings.save(saved);
      }
      logLine(result.cancelled ? `Backup cancelled. ${result.ok} item(s) completed.` : `Backup finished. ${result.ok} item(s) copied.`);
      if (accessIssue) await notifyAdminNeeded({ message: accessIssue });
      else await notifyJobOutcome('backup', result, `Copied ${result.ok} item(s) to ${result.vault}.`);
      return result;
    } catch (error) {
      if (isAccessDenied(error)) await notifyAdminNeeded(error);
      else await notify({ kind: 'job', title: 'Backup interrupted', message: error && error.message ? error.message : 'The backup did not finish.' });
      throw error;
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

  ipcMain.handle('husk:backups:verify', async (event, payload) => {
    assertMainWindow(event);
    const directory = typeof payload === 'string' ? payload : text(payload && payload.directory, 32760);
    const deep = typeof payload === 'object' && payload !== null && payload.deep === true;
    if (!directory || directory.length > 32760) throw new TypeError('Invalid backup path');
    return verifyBackup(directory, (progress) => {
      sendEvent({ event: 'verification-progress', directory, deep, ...progress });
    }, { deep });
  });

  ipcMain.handle('husk:backups:detail', async (event, directory) => {
    assertMainWindow(event);
    if (typeof directory !== 'string' || !directory.trim() || directory.length > 32760) throw new TypeError('Invalid backup path');
    return readBackupDetail(directory);
  });

  ipcMain.handle('husk:restore:plan', async (event, payload) => {
    assertMainWindow(event);
    const validated = validateRestorePayload(payload);
    const documents = app.getPath('documents');
    const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '');
    const currentSteam = await findSteamRoot();
    return planRestore({
      ...validated,
      safetyRoot: path.join(documents, 'Husk Restore Safety', stamp),
      documents,
      currentSteam: currentSteam || '',
    });
  });

  ipcMain.handle('husk:restore:start', async (event, payload) => {
    assertMainWindow(event);
    if (restoreJob) throw new Error('A restore is already running.');
    if (backupJob) throw new Error('Wait for the backup to finish first.');
    const validated = validateRestorePayload(payload);
    const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '');
    const documents = app.getPath('documents');
    const itemCount = validated.selections ? validated.selections.length : validated.directories.length;
    const job = createJobControl();
    restoreJob = job;
    logLine(`Restore started: ${itemCount} backup(s).`);
    sendEvent({ event: 'job-state', job: 'restore', running: true, paused: false });
    let accessIssue = '';
    try {
      const currentSteam = await findSteamRoot();
      const result = await restoreBackups({
        ...validated,
        safetyRoot: path.join(documents, 'Husk Restore Safety', stamp),
        documents,
        currentSteam: currentSteam || '',
        isCancelled: job.isCancelled,
        checkpoint: job.checkpoint,
        onProgress: (progress) => sendEvent({ event: 'restore-progress', ...progress, paused: job.paused }),
        onLog: (message) => {
          if (!accessIssue && isAccessDenied(message)) accessIssue = String(message);
          const line = logLine(String(message));
          sendEvent({ event: 'restore-log', message: line });
        },
      });
      logLine(result.cancelled ? `Restore cancelled. ${result.ok} item(s) completed.` : `Restore finished. ${result.ok} item(s) restored.`);
      const extra = result.safetyRoot ? ` Existing data was copied to ${result.safetyRoot} first.` : '';
      if (accessIssue) await notifyAdminNeeded({ message: accessIssue });
      else await notifyJobOutcome('restore', result, `Restored ${result.ok} item(s).${extra}`);
      return result;
    } catch (error) {
      if (isAccessDenied(error)) await notifyAdminNeeded(error);
      else await notify({ kind: 'job', title: 'Restore interrupted', message: error && error.message ? error.message : 'The restore did not finish.' });
      throw error;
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
    icon: path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const pushWindowState = () => sendEvent({ event: 'window-state', maximized: !!(mainWindow && mainWindow.isMaximized()) });
  mainWindow.on('maximize', pushWindowState);
  mainWindow.on('unmaximize', pushWindowState);
  mainWindow.on('enter-full-screen', pushWindowState);
  mainWindow.on('leave-full-screen', pushWindowState);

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

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (Array.isArray(argv) && argv.includes('--scheduled-backup')) {
      void runScheduledBackups('task').catch(() => {});
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    await migrateLegacyAppData();
    protocol.handle('husk-media', createMediaHandler((target) => mediaAllowlist.has(target)));
    registerIpc();
    const saved = await settings.load();
    if (headlessScheduled) {
      try { await runScheduledBackups('task'); }
      catch (error) { logLine(`Scheduled backup failed: ${error && error.message ? error.message : error}`); }
      disposeScanWatchers();
      app.quit();
      return;
    }
    Menu.setApplicationMenu(null);
    await createWindow();
    startScheduleTimer(saved);
    void syncScheduledTask(saved).catch(() => {});
    if (saved.preferences && saved.preferences.autoCheckUpdates !== false) {
      setTimeout(() => { void runAutoUpdateCheck(false).catch(() => {}); }, 4000);
    }
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  }).catch((error) => {
    dialog.showErrorBox('Husk failed to start', error && error.message ? error.message : String(error));
    app.quit();
  });
}

app.on('window-all-closed', () => { disposeScanWatchers(); if (process.platform !== 'darwin') app.quit(); });
