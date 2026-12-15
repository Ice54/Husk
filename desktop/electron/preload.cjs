const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('husk', Object.freeze({
  getState: () => ipcRenderer.invoke('husk:app:state'),
  isAdmin: () => ipcRenderer.invoke('husk:app:isAdmin'),
  restartAdmin: () => ipcRenderer.invoke('husk:app:restartAdmin'),
  listDrives: () => ipcRenderer.invoke('husk:drives:list'),
  findBackups: () => ipcRenderer.invoke('husk:backups:find'),
  scanLibrary: (force) => ipcRenderer.invoke('husk:library:scan', { force: !!force }),
  getArt: (request) => ipcRenderer.invoke('husk:art:get', request),
  getClipFiles: (folder) => ipcRenderer.invoke('husk:clips:files', folder),
  prepareClipAudio: (video, sidecars) => ipcRenderer.invoke('husk:clips:audio', { video, sidecars }),
  exportClip: (payload) => ipcRenderer.invoke('husk:clips:export', payload),
  getFfmpegStatus: () => ipcRenderer.invoke('husk:ffmpeg:status'),
  downloadFfmpeg: () => ipcRenderer.invoke('husk:ffmpeg:download'),
  measurePath: (folder) => ipcRenderer.invoke('husk:path:size', folder),
  chooseFolder: (title) => ipcRenderer.invoke('husk:folder:choose', { title }),
  addLibraryFolder: (kind, folder) => ipcRenderer.invoke('husk:folders:add', { kind, folder }),
  removeLibraryFolder: (kind, folder) => ipcRenderer.invoke('husk:folders:remove', { kind, folder }),
  startBackup: (payload) => ipcRenderer.invoke('husk:backup:start', payload),
  cancelBackup: () => ipcRenderer.invoke('husk:backup:cancel'),
  pauseBackup: (value) => ipcRenderer.invoke('husk:backup:pause', value),
  verifyBackup: (directory) => ipcRenderer.invoke('husk:backups:verify', directory),
  getBackupDetail: (directory) => ipcRenderer.invoke('husk:backups:detail', directory),
  startRestore: (payload) => ipcRenderer.invoke('husk:restore:start', payload),
  cancelRestore: () => ipcRenderer.invoke('husk:restore:cancel'),
  pauseRestore: (value) => ipcRenderer.invoke('husk:restore:pause', value),
  chooseDestination: () => ipcRenderer.invoke('husk:destination:choose'),
  setDestination: (value) => ipcRenderer.invoke('husk:destination:set', value),
  openPath: (value) => ipcRenderer.invoke('husk:path:open', value),
  showPath: (value) => ipcRenderer.invoke('husk:path:reveal', value),
  getLog: () => ipcRenderer.invoke('husk:log:get'),
  clearLog: () => ipcRenderer.invoke('husk:log:clear'),
  saveGridKey: (key) => ipcRenderer.invoke('husk:settings:saveKey', key),
  clearArtCache: () => ipcRenderer.invoke('husk:settings:clearArt'),
  openDataFolder: () => ipcRenderer.invoke('husk:settings:openData'),
  deleteClip: (payload) => ipcRenderer.invoke('husk:clips:delete', payload),
  onEvent(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, message) => callback(message);
    ipcRenderer.on('husk:event', handler);
    return () => ipcRenderer.removeListener('husk:event', handler);
  },
}));
