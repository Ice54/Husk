const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { createSettingsStore } = require('./services/settings.cjs');
const { listDrives } = require('./services/drives.cjs');
const { findBackups, verifyBackup } = require('./services/backup-service.cjs');
const { scanGames, scoreDriveSignature, scanVersion } = require('./services/scanner.cjs');
const { createScanCache } = require('./services/scan-cache.cjs');

app.setName('Husk');
app.setAppUserModelId('app.husk.desktop');

let mainWindow;
const settings = createSettingsStore(app.getPath('userData'), app.getPath('appData'));
const scanCache = createScanCache(app.getPath('userData'));

function sendEvent(message) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('husk:event', message);
}

function assertMainWindow(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Untrusted renderer');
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
    return { name: app.getName(), version: app.getVersion(), platform: process.platform, settings: saved };
  });

  ipcMain.handle('husk:drives:list', async (event) => {
    assertMainWindow(event);
    return listDrives();
  });

  ipcMain.handle('husk:backups:find', async (event) => {
    assertMainWindow(event);
    return findBackups();
  });

  ipcMain.handle('husk:games:scan', async (event, options) => {
    assertMainWindow(event);
    const force = !!(options && options.force);
    const saved = await settings.load();
    const drives = (await listDrives()).filter((drive) => drive.ready).map((drive) => drive.root);
    const signature = scoreDriveSignature(drives);
    const fingerprint = JSON.stringify({ scanner: scanVersion, folders: saved.folders, destination: saved.destination, drives: signature });
    if (!force) {
      const cached = await scanCache.load(fingerprint);
      if (cached) return { games: cached.games, notes: cached.notes, watchPaths: cached.watchPaths, steamRoot: cached.steamRoot, cached: true, scannedAt: cached.savedUtc };
    }
    sendEvent({ event: 'scan-progress', stage: 'Scanning Steam, Epic, known game folders, and Minecraft launchers…' });
    const result = await scanGames({ drives, customFolders: saved.folders.games });
    const savedCache = await scanCache.save(fingerprint, signature, result);
    sendEvent({ event: 'scan-progress', stage: `Found ${result.games.length} game(s).`, done: true });
    return { ...result, cached: false, scannedAt: savedCache.savedUtc };
  });

  ipcMain.handle('husk:backups:verify', async (event, directory) => {
    assertMainWindow(event);
    if (typeof directory !== 'string' || directory.length > 32760) throw new TypeError('Invalid backup path');
    return verifyBackup(directory, (progress) => {
      sendEvent({ event: 'verification-progress', directory, ...progress });
    });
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
  registerIpc();
  await settings.load();
  await createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}).catch((error) => {
  dialog.showErrorBox('Husk failed to start', error && error.message ? error.message : String(error));
  app.quit();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
