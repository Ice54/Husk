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

  interface HuskBackupSaveDetail {
    dir: string;
    stored: string;
    size: number;
    label: string;
    program: boolean;
  }

  interface HuskBackupFileDetail {
    file: string;
    original: string;
    title: string;
    franchise: string;
    system: string;
    size: number;
    isSave: boolean;
  }

  interface HuskBackupDetail {
    directory: string;
    name: string;
    kind: string;
    kindName: string;
    provider: string;
    date: string;
    complete: boolean;
    size: number;
    hasGame: boolean;
    gameSize: number;
    installPath: string;
    installFolder: string;
    steamAppsDir: string;
    steamRoot: string;
    launcherFile: string;
    saves: HuskBackupSaveDetail[];
    files: HuskBackupFileDetail[];
  }

  interface HuskRestoreRequest {
    directories: string[];
    custom: boolean;
    customDir?: string;
    includePrimary: boolean;
    includeData: boolean;
    safety: boolean;
  }

  interface HuskRestoreResult {
    ok: number;
    problems: string[];
    cancelled: boolean;
    notes: string[];
    restoredBytes: number;
    restoredFiles: number;
    safetyRoot: string;
  }

  interface HuskGameSave {
    folder: string;
    source: string;
    selected?: boolean;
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

  interface HuskEmulatorComp {
    label: string;
    folder: string;
    exclude: string[];
    selected: boolean;
    size: number;
  }

  interface HuskEmulator {
    name: string;
    systems: string;
    exe: string;
    programDir: string;
    size: number;
    comps: HuskEmulatorComp[];
  }

  interface HuskRomSystem {
    id: string;
    name: string;
    libretro: string;
  }

  interface HuskRom {
    path: string;
    fileName: string;
    title: string;
    headerTitle: string;
    artTitle: string;
    franchise: string;
    system: HuskRomSystem;
    size: number;
    parts: string[];
    saves: string[];
    totalSize: number;
  }

  interface HuskClipGroup {
    name: string;
    folder: string;
    videos: number;
    images: number;
    size: number;
    newest: string;
    newestFile: string;
  }

  interface HuskClipFile {
    path: string;
    name: string;
    date: string;
    size: number;
    isVideo: boolean;
    audioTracks: string[];
  }

  type HuskArtRequest =
    | { type: 'steam'; id: string }
    | { type: 'search'; name: string }
    | { type: 'libretro'; system: string; title: string }
    | { type: 'icon'; file: string }
    | { type: 'thumbnail'; file: string };

  type HuskLibraryFolderKind = 'games' | 'emulators' | 'roms' | 'clips';

  interface HuskScanResult {
    games: HuskGame[];
    emulators: HuskEmulator[];
    roms: HuskRom[];
    clips: HuskClipGroup[];
    notes: string[];
    watchPaths: string[];
    steamRoot: string;
    cached: boolean;
    scannedAt: number;
  }

  interface HuskBackupResult {
    vault: string;
    ok: number;
    problems: string[];
    cancelled: boolean;
    copiedBytes: number;
    copiedFiles: number;
    skipped: number;
  }

  interface HuskBackupRequest {
    games: HuskGame[];
    emulators?: HuskEmulator[];
    roms?: HuskRom[];
    clips?: HuskClipGroup[];
    includeGame: boolean;
    includeSaves: boolean;
    selectedSaves?: string[];
  }

  type HuskPage = 'home' | 'library' | 'clips' | 'backup' | 'restore' | 'activity' | 'settings';

  interface HuskPreferences {
    theme: 'dark';
    startupPage: HuskPage | 'remember';
    lastPage: HuskPage;
    backupIncludeGame: boolean;
    backupIncludeSaves: boolean;
    restoreSafety: boolean;
    confirmRestore: boolean;
    autoCheckUpdates: boolean;
  }

  type HuskScheduleFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'interval';
  type HuskScheduleChoice = 'inherit' | 'off' | HuskScheduleFrequency;

  interface HuskSchedule {
    enabled: boolean;
    frequency: HuskScheduleFrequency;
    intervalDays: number;
    dayOfWeek: number;
    dayOfMonth: number;
    time: string;
    runWhenClosed: boolean;
    createdAt: string;
    categories: Record<HuskLibraryFolderKind, HuskScheduleChoice>;
    overrides: Record<string, HuskScheduleChoice>;
  }

  interface HuskScheduleState {
    version: number;
    lastRun: Record<string, string>;
    lastScheduleRun: string;
  }

  interface HuskScheduleItem {
    kind: HuskLibraryFolderKind;
    key: string;
    name: string;
    detail: string;
  }

  interface HuskScheduleInfo {
    schedule: HuskSchedule;
    state: HuskScheduleState;
    items: HuskScheduleItem[];
    task: { ok: boolean; error: string };
  }

  interface HuskScheduleRunResult {
    ran: boolean;
    due: number;
    ok: number;
    problems: string[];
    cancelled: boolean;
    message: string;
  }

  interface HuskNotification {
    id: string;
    kind: string;
    title: string;
    message: string;
    action: string;
    actionLabel: string;
    meta: Record<string, unknown>;
    createdAt: string;
    read: boolean;
  }

  interface HuskUpdateResult {
    ok: boolean;
    currentVersion: string;
    latestVersion?: string;
    updateAvailable?: boolean;
    releaseUrl?: string;
    releaseName?: string;
    notes?: string;
    publishedAt?: string;
    error?: string;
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
    preferences: HuskPreferences;
    schedule: HuskSchedule;
  }

  interface HuskClipAudioTrack {
    url: string;
    label: string;
    kind: 'embedded' | 'sidecar';
    index: number;
  }

  interface HuskClipAudio {
    ok: boolean;
    ffmpeg: boolean;
    trackCount: number;
    tracks: HuskClipAudioTrack[];
    error: string;
  }

  interface HuskClipExportRequest {
    video: string;
    sidecars: string[];
    mode: 'trim' | 'frame';
    start?: number;
    end?: number;
    position?: number;
    precise?: boolean;
    volumes?: number[];
  }

  interface HuskClipExportResult {
    ok: boolean;
    cancelled: boolean;
    path: string;
    output: string;
  }

  interface Window {
    husk: {
      getState(): Promise<{ name: string; version: string; platform: string; admin: boolean; settings: HuskSettings }>;
      isAdmin(): Promise<boolean>;
      restartAdmin(): Promise<{ ok: boolean; error: string }>;
      listDrives(): Promise<HuskDrive[]>;
      findBackups(): Promise<HuskBackup[]>;
      scanLibrary(force?: boolean): Promise<HuskScanResult>;
      getArt(request: HuskArtRequest): Promise<string | null>;
      getClipFiles(folder: string): Promise<HuskClipFile[]>;
      prepareClipAudio(video: string, sidecars: string[]): Promise<HuskClipAudio>;
      exportClip(payload: HuskClipExportRequest): Promise<HuskClipExportResult>;
      getFfmpegStatus(): Promise<{ found: boolean; path: string }>;
      downloadFfmpeg(): Promise<{ ok: boolean; path: string; error: string }>;
      measurePath(folder: string): Promise<number>;
      chooseFolder(title?: string): Promise<string | null>;
      addLibraryFolder(kind: HuskLibraryFolderKind, folder: string): Promise<HuskSettings['folders']>;
      removeLibraryFolder(kind: HuskLibraryFolderKind, folder: string): Promise<HuskSettings['folders']>;
      startBackup(payload: HuskBackupRequest): Promise<HuskBackupResult>;
      cancelBackup(): Promise<boolean>;
      pauseBackup(value: boolean): Promise<boolean>;
      verifyBackup(directory: string): Promise<HuskVerifyResult>;
      getBackupDetail(directory: string): Promise<HuskBackupDetail>;
      startRestore(payload: HuskRestoreRequest): Promise<HuskRestoreResult>;
      cancelRestore(): Promise<boolean>;
      pauseRestore(value: boolean): Promise<boolean>;
      chooseDestination(): Promise<string | null>;
      setDestination(value: string): Promise<string>;
      openPath(value: string): Promise<string>;
      showPath(value: string): Promise<void>;
      getLog(): Promise<{ lines: string[]; path: string }>;
      clearLog(): Promise<{ lines: string[]; path: string }>;
      saveGridKey(key: string): Promise<HuskSettings>;
      clearArtCache(): Promise<{ removed: number }>;
      openDataFolder(): Promise<string>;
      deleteClip(payload: { folder: string; file: string }): Promise<{ ok: boolean; deleted: string[] }>;
      minimizeWindow(): Promise<boolean>;
      toggleMaximizeWindow(): Promise<{ maximized: boolean }>;
      closeWindow(): Promise<boolean>;
      getWindowState(): Promise<{ maximized: boolean }>;
      listNotifications(): Promise<HuskNotification[]>;
      markNotificationRead(id: string): Promise<HuskNotification[]>;
      markAllNotificationsRead(): Promise<HuskNotification[]>;
      clearNotifications(): Promise<HuskNotification[]>;
      updatePreferences(patch: Partial<HuskPreferences>): Promise<HuskSettings>;
      getScheduleInfo(): Promise<HuskScheduleInfo>;
      saveSchedule(schedule: Partial<HuskSchedule>): Promise<{ schedule: HuskSchedule; state: HuskScheduleState; task: { ok: boolean; error: string } }>;
      runScheduledBackupsNow(): Promise<HuskScheduleRunResult>;
      checkForUpdates(): Promise<HuskUpdateResult>;
      openReleasePage(url?: string): Promise<boolean>;
      onEvent(callback: (message: { event: string; [key: string]: unknown }) => void): () => void;
    };
  }
}
