'use client';

import { BackupPanel } from '@/components/backup-panel';
import { RestoreView } from '@/components/restore-view';
import { handleTabListKeyDown } from '@/lib/use-tabs';

export type BackupsTab = 'backup' | 'restore';

const tabIds: readonly BackupsTab[] = ['backup', 'restore'];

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
  onOpenHome,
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
  onOpenHome?: () => void;
  onBackupFinished: (result: HuskBackupResult) => void;
  backups: HuskBackup[];
  backupsLoaded: boolean;
  backupsBusy: boolean;
  onRescanBackups: () => void | Promise<void>;
  onVersionsChanged: (root: string, versions: HuskBackupVersion[]) => void;
}) {
  const labels: Record<BackupsTab, string> = { backup: 'Back up', restore: 'Restore' };
  return <div className="backups-view">
    <div className="tabs backups-tabs" role="tablist" aria-label="Backup and restore">
      {tabIds.map((id) => <button
        key={id}
        type="button"
        role="tab"
        id={`backups-tab-${id}`}
        data-tab-id={id}
        aria-selected={tab === id}
        aria-controls={`backups-panel-${id}`}
        tabIndex={tab === id ? 0 : -1}
        className={`tab ${tab === id ? 'on' : ''}`}
        onClick={() => onTabChange(id)}
        onKeyDown={(event) => handleTabListKeyDown(tabIds, tab, onTabChange, event)}
      >{labels[id]}</button>)}
    </div>

    <div role="tabpanel" id="backups-panel-backup" aria-labelledby="backups-tab-backup" tabIndex={0} hidden={tab !== 'backup'}>
      {tab === 'backup' && <BackupPanel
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
        onOpenHome={onOpenHome}
        onBackupFinished={onBackupFinished}
      />}
    </div>
    <div role="tabpanel" id="backups-panel-restore" aria-labelledby="backups-tab-restore" tabIndex={0} hidden={tab !== 'restore'}>
      {tab === 'restore' && <RestoreView
        backups={backups}
        backupsLoaded={backupsLoaded}
        backupsBusy={backupsBusy}
        onRescan={onRescanBackups}
        onVersionsChanged={onVersionsChanged}
        settings={settings}
        formatBytes={formatBytes}
        onMessage={onMessage}
      />}
    </div>
  </div>;
}
