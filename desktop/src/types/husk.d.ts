export {};

declare global {
  interface HuskDrive {
    root: string;
    label: string;
    format: string;
    type: string;
    ready: boolean;
    total: number;
    free: number;
  }

  interface HuskBackup {
    id: string;
    directory: string;
    name: string;
    kind: string;
    provider: string;
    date: string;
    size: number;
    complete: boolean;
    integrity: boolean;
    contents: string;
    folderCount: number;
  }

  interface HuskVerifyResult {
    hasIndex: boolean;
    complete: boolean;
    hasErrors: boolean;
    checked: number;
    missing?: number;
    mismatched?: number;
    unsafe?: number;
    bytes?: number;
    issues?: string[];
    summary: string;
  }

  interface HuskGameSave {
    folder: string;
    source: string;
  }

  interface HuskGame {
    provider: string;
    name: string;
    id: string;
    installPath: string;
    installFolder: string;
    launcherFile: string;
    steamAppsDir: string;
    artName: string;
    artId: string;
    size: number;
    saves: HuskGameSave[];
  }

  interface HuskScanResult {
    games: HuskGame[];
    notes: string[];
    watchPaths: string[];
    steamRoot: string;
    cached: boolean;
    scannedAt: number;
  }

  interface HuskSettings {
    destination: string;
    lastBackup: string;
    lastInfo: string;
    gridKey: string;
    folders: {
      games: string[];
      emulators: string[];
      roms: string[];
      clips: string[];
    };
  }

  interface Window {
    husk: {
      getState(): Promise<{ name: string; version: string; platform: string; settings: HuskSettings }>;
      listDrives(): Promise<HuskDrive[]>;
      findBackups(): Promise<HuskBackup[]>;
      scanGames(force?: boolean): Promise<HuskScanResult>;
      verifyBackup(directory: string): Promise<HuskVerifyResult>;
      chooseDestination(): Promise<string | null>;
      setDestination(value: string): Promise<string>;
      openPath(value: string): Promise<string>;
      onEvent(callback: (message: { event: string; [key: string]: unknown }) => void): () => void;
    };
  }
}
