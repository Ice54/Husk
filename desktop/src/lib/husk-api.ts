export const huskApi = {
  getState: () => window.husk.getState(),
  listDrives: () => window.husk.listDrives(),
  findBackups: () => window.husk.findBackups(),
  scanGames: (force?: boolean) => window.husk.scanGames(force),
  verifyBackup: (directory: string) => window.husk.verifyBackup(directory),
  chooseDestination: () => window.husk.chooseDestination(),
  onEvent: (callback: (message: { event: string; directory?: string; [key: string]: unknown }) => void) => window.husk.onEvent(callback),
  setDestination: (value: string) => window.husk.setDestination(value),
  openPath: (value: string) => window.husk.openPath(value),
};
