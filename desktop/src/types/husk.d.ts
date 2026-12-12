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

  interface HuskSettings {
    destination: string;
    lastBackup: string;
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
      verifyBackup(directory: string): Promise<HuskVerifyResult>;
      chooseDestination(): Promise<string | null>;
      setDestination(value: string): Promise<string>;
      openPath(value: string): Promise<string>;
      onEvent(callback: (message: { event: string; [key: string]: unknown }) => void): () => void;
    };
  }
}
