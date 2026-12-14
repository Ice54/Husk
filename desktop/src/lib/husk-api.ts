export const huskApi = {
  getState: () => window.husk.getState(),
  listDrives: () => window.husk.listDrives(),
  findBackups: () => window.husk.findBackups(),
  scanLibrary: (force?: boolean) => window.husk.scanLibrary(force),
  getArt: (request: HuskArtRequest) => window.husk.getArt(request),
  getClipFiles: (folder: string) => window.husk.getClipFiles(folder),
  prepareClipAudio: (video: string, sidecars: string[]) => window.husk.prepareClipAudio(video, sidecars),
  exportClip: (payload: HuskClipExportRequest) => window.husk.exportClip(payload),
  getFfmpegStatus: () => window.husk.getFfmpegStatus(),
  downloadFfmpeg: () => window.husk.downloadFfmpeg(),
  measurePath: (folder: string) => window.husk.measurePath(folder),
  chooseFolder: (title?: string) => window.husk.chooseFolder(title),
  addLibraryFolder: (kind: HuskLibraryFolderKind, folder: string) => window.husk.addLibraryFolder(kind, folder),
  removeLibraryFolder: (kind: HuskLibraryFolderKind, folder: string) => window.husk.removeLibraryFolder(kind, folder),
  startBackup: (payload: HuskBackupRequest) => window.husk.startBackup(payload),
  cancelBackup: () => window.husk.cancelBackup(),
  verifyBackup: (directory: string) => window.husk.verifyBackup(directory),
  getBackupDetail: (directory: string) => window.husk.getBackupDetail(directory),
  startRestore: (payload: HuskRestoreRequest) => window.husk.startRestore(payload),
  cancelRestore: () => window.husk.cancelRestore(),
  chooseDestination: () => window.husk.chooseDestination(),
  onEvent: (callback: (message: { event: string; directory?: string; [key: string]: unknown }) => void) => window.husk.onEvent(callback),
  setDestination: (value: string) => window.husk.setDestination(value),
  openPath: (value: string) => window.husk.openPath(value),
  showPath: (value: string) => window.husk.showPath(value),
};

export function clipMediaUrl(value: string) {
  return `husk-media://local/${encodeURIComponent(value)}`;
}
