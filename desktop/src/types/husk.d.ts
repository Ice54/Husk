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

  interface HuskBackupVersion {
    id: string;
    directory: string;
    date: string;
    backupDate: string;
    size: number;
    complete: boolean;
    pinned: boolean;
    latest: boolean;
    legacy: boolean;
    kind: string;
    name: string;
    provider: string;
  }

  interface HuskBackup {
    id: string;
    directory: string;
    name: string;
    kind: string;
    kindKey?: string;
    provider: string;
    date: string;
    size: number;
    complete: boolean;
    integrity: boolean;
    contents: string;
    folderCount: number;
    pinned?: boolean;
    versionCount?: number;
    versions?: HuskBackupVersion[];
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
    deep?: boolean;
    hashed?: number;
    hashAvailable?: number;
    hashMismatched?: number;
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
    itemRoot?: string;
    versionId?: string;
    versionDate?: string;
    archivedAt?: string;
    pinned?: boolean;
    latest?: boolean;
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

  interface HuskRestoreSelection {
    root: string;
    version: string;
    components?: string[] | null;
    versionOverrides?: Record<string, string>;
    includePrimary?: boolean;
    includeData?: boolean;
    customDir?: string;
  }

  interface HuskRestoreRequest {
    directories?: string[];
    selections?: HuskRestoreSelection[];
    custom: boolean;
    customDir?: string;
    includePrimary: boolean;
    includeData: boolean;
    safety: boolean;
    conflictMode?: 'merge' | 'replace';
    clipCustom?: boolean;
    deleteAfterRestore?: boolean;
  }

  interface HuskRestorePlanTarget {
    target: string;
    targetKind: string;
    sourceRelative: string;
    sourceDirectory: string;
    sourceVersionId: string;
    sourceVersionDate: string;
    bytes: number;
    exists: boolean;
    overwrite: boolean;
    safety: boolean;
    blocked: boolean;
    blockedReason: string;
    meta?: Record<string, unknown>;
  }

  interface HuskRestorePlanComponent {
    id: string;
    label: string;
    category: 'primary' | 'data' | string;
    sourceVersionId: string;
    sourceVersionDate: string;
    sourceVersionDirectory: string;
    targetKind: string;
    targets: HuskRestorePlanTarget[];
    bytes: number;
    exists: boolean;
    overwrite: boolean;
    safety: boolean;
    blocked: boolean;
    blockedReason: string;
  }

  interface HuskRestorePlanItem {
    root: string;
    directory: string;
    name: string;
    kind: string;
    kindName: string;
    provider: string;
    primaryVersion: {
      id: string;
      directory: string;
      date: string;
      latest: boolean;
      pinned: boolean;
    };
    versions: HuskBackupVersion[];
    components: HuskRestorePlanComponent[];
  }

  interface HuskRestorePlan {
    ok: boolean;
    safetyRoot: string;
    items: HuskRestorePlanItem[];
    totals: {
      items: number;
      components: number;
      bytes: number;
      conflicts: number;
      blocked: number;
      safetyCopies: number;
    };
    warnings: string[];
    options: Record<string, unknown>;
  }

  interface HuskRestoreComponentResult {
    id: string;
    label: string;
    category: string;
    sourceVersionDirectory: string;
    sourceVersionId: string;
    sourceVersionDate: string;
    targets: string[];
    safetyPaths: string[];
    ok: boolean;
    bytes: number;
    files: number;
    error: string;
  }

  interface HuskRestoreItemResult {
    name: string;
    root: string;
    kind: string;
    kindName: string;
    ok: boolean;
    cancelled?: boolean;
    components: HuskRestoreComponentResult[];
  }

  interface HuskRestoreResult {
    ok: number;
    problems: string[];
    cancelled: boolean;
    notes: string[];
    restoredBytes: number;
    restoredFiles: number;
    safetyRoot: string;
    items?: HuskRestoreItemResult[];
    deletedVersions?: Array<{ item: string; directory: string; versionId: string }>;
    cleanupProblems?: string[];
    totals?: {
      items: number;
      components: number;
      restoredComponents: number;
      failedComponents: number;
    };
  }

  interface HuskRetention {
    mode: 'count' | 'all';
    keep: number;
  }

  interface HuskErrorReportBundleInfo {
    filename: string;
    entries: string[];
    logLines: number;
    logBytes: number;
  }

  interface HuskErrorReport {
    report: string;
    issueBody: string;
    title: string;
    githubUrl: string;
    includeLogs: boolean;
    includeScreenshot: boolean;
    bundle: HuskErrorReportBundleInfo;
  }

  interface HuskSavedErrorReport {
    ok: boolean;
    path: string;
    directory: string;
    filename: string;
    entries: string[];
    logLines: number;
    logBytes: number;
    issueBody: string;
    report: string;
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
    deepVerify?: boolean;
  }

  type HuskPage = 'home' | 'library' | 'backups' | 'activity' | 'settings';

  type HuskTheme = 'dark' | 'obsidian' | 'alabaster';
  type HuskThemeSource = 'default' | 'user' | 'suite';

  interface HuskPreferences {
    theme: HuskTheme;
    themeSource?: HuskThemeSource;
    startupPage: HuskPage | 'remember';
    lastPage: HuskPage;
    backupIncludeGame: boolean;
    backupIncludeSaves: boolean;
    backupDeepVerify?: boolean;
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
    retention: HuskRetention;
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
      listBackupVersions(itemRoot: string): Promise<HuskBackupVersion[]>;
      setBackupVersionPin(payload: { directory: string; pinned: boolean }): Promise<{ directory: string; pinned: boolean; versionId: string }>;
      deleteBackupVersion(payload: { itemRoot: string; versionDirectory: string }): Promise<{ ok: boolean }>;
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
      verifyBackup(directory: string, options?: { deep?: boolean }): Promise<HuskVerifyResult>;
      getBackupDetail(directory: string): Promise<HuskBackupDetail>;
      planRestore(payload: HuskRestoreRequest): Promise<HuskRestorePlan>;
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
      updateRetention(patch: Partial<HuskRetention>): Promise<HuskSettings>;
      previewErrorReport(payload?: { includeLogs?: boolean; includeScreenshot?: boolean }): Promise<HuskErrorReport>;
      saveErrorReport(payload?: { includeLogs?: boolean; includeScreenshot?: boolean }): Promise<HuskSavedErrorReport>;
      openErrorReportIssue(payload: { title: string; body: string }): Promise<boolean>;
      getScheduleInfo(): Promise<HuskScheduleInfo>;
      saveSchedule(schedule: Partial<HuskSchedule>): Promise<{ schedule: HuskSchedule; state: HuskScheduleState; task: { ok: boolean; error: string } }>;
      runScheduledBackupsNow(): Promise<HuskScheduleRunResult>;
      checkForUpdates(): Promise<HuskUpdateResult>;
      openReleasePage(url?: string): Promise<boolean>;
      onEvent(callback: (message: { event: string; [key: string]: unknown }) => void): () => void;
    };
  }
}
