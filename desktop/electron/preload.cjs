const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('husk', Object.freeze({
  getState: () => ipcRenderer.invoke('husk:app:state'),
  listDrives: () => ipcRenderer.invoke('husk:drives:list'),
  findBackups: () => ipcRenderer.invoke('husk:backups:find'),
  scanGames: (force) => ipcRenderer.invoke('husk:games:scan', { force: !!force }),
  verifyBackup: (directory) => ipcRenderer.invoke('husk:backups:verify', directory),
  chooseDestination: () => ipcRenderer.invoke('husk:destination:choose'),
  setDestination: (value) => ipcRenderer.invoke('husk:destination:set', value),
  openPath: (value) => ipcRenderer.invoke('husk:path:open', value),
  onEvent(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, message) => callback(message);
    ipcRenderer.on('husk:event', handler);
    return () => ipcRenderer.removeListener('husk:event', handler);
  },
}));
