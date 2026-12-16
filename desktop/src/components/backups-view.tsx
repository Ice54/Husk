'use client';

import { BackupPanel } from '@/components/backup-panel';
import { RestoreView } from '@/components/restore-view';

export type BackupsTab = 'backup' | 'restore';

export function BackupsView({
  tab,
  onTabChange,
  selectedGames,
  selectedEmulators,
  selectedRoms,
  selectedClips,
  destination,
  settings,
  formatBytes,
  onMessage,
  onSettingsChange,
  onOpenLibrary,
  onOpenRetention,
  onBackupFinished,
  backups,
  backupsLoaded,
  backupsBusy,
  onRescanBackups,
  onVersionsChanged,
}: {
  tab: BackupsTab;
  onTabChange: (tab: BackupsTab) => void;
  selectedGames: HuskGame[];
  selectedEmulators: HuskEmulator[];
  selectedRoms: HuskRom[];
  selectedClips: HuskClipGroup[];
  destination: string;
  settings: HuskSettings | null;
  formatBytes: (value: number) => string;
  onMessage: (message: string, kind?: string) => void;
  onSettingsChange: (settings: HuskSettings) => void;
  onOpenLibrary: () => void;
  onOpenRetention: () => void;
  onBackupFinished: (result: HuskBackupResult) => void;
  backups: HuskBackup[];
  backupsLoaded: boolean;
  backupsBusy: boolean;
  onRescanBackups: () => void | Promise<void>;
  onVersionsChanged: (root: string, versions: HuskBackupVersion[]) => void;
}) {
  return <div className="backups-view">
    <div className="tabs backups-tabs" role="tablist" aria-label="Backup and restore">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'backup'}
        className={`tab ${tab === 'backup' ? 'on' : ''}`}
        onClick={() => onTabChange('backup')}
      >Back up</button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'restore'}
        className={`tab ${tab === 'restore' ? 'on' : ''}`}
        onClick={() => onTabChange('restore')}
      >Restore</button>
    </div>

    <div hidden={tab !== 'backup'}>
      <BackupPanel
        selectedGames={selectedGames}
        selectedEmulators={selectedEmulators}
        selectedRoms={selectedRoms}
        selectedClips={selectedClips}
        destination={destination}
        settings={settings}
        formatBytes={formatBytes}
        onMessage={onMessage}
        onSettingsChange={onSettingsChange}
        onOpenLibrary={onOpenLibrary}
        onOpenRetention={onOpenRetention}
        onBackupFinished={onBackupFinished}
      />
    </div>
    <div hidden={tab !== 'restore'}>
      <RestoreView
        backups={backups}
        backupsLoaded={backupsLoaded}
        backupsBusy={backupsBusy}
        onRescan={onRescanBackups}
        onVersionsChanged={onVersionsChanged}
        settings={settings}
        formatBytes={formatBytes}
        onMessage={onMessage}
      />
    </div>
  </div>;
}
