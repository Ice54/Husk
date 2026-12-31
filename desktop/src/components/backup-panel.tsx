'use client';

import { useEffect, useState } from 'react';
import { huskApi } from '@/lib/husk-api';
import { plural, pluralWord } from '@/lib/plural';

export function BackupPanel({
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
  onOpenHome,
}: {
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
  onOpenHome?: () => void;
}) {
  const [includeGame, setIncludeGame] = useState(true);
  const [includeSaves, setIncludeSaves] = useState(true);
  const [deepVerify, setDeepVerify] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState({ copiedBytes: 0, totalBytes: 0, copiedFiles: 0 });
  const [paused, setPaused] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [lastResult, setLastResult] = useState<HuskBackupResult | null>(null);

  useEffect(() => {
    if (!settings) return;
    setIncludeGame(settings.preferences.backupIncludeGame !== false);
    setIncludeSaves(settings.preferences.backupIncludeSaves !== false);
    setDeepVerify(settings.preferences.backupDeepVerify === true);
  }, [
    settings?.preferences.backupIncludeGame,
    settings?.preferences.backupIncludeSaves,
    settings?.preferences.backupDeepVerify,
  ]);

  useEffect(() => huskApi.onEvent((event) => {
    if (event.event === 'backup-progress') {
      if (event.status) setStatus(String(event.status));
      setPaused(!!event.paused);
      setProgress({
        copiedBytes: Number(event.copiedBytes || 0),
        totalBytes: Number(event.totalBytes || 0),
        copiedFiles: Number(event.copiedFiles || 0),
      });
    } else if (event.event === 'backup-log') {
      setLog((current) => [...current.slice(-150), String(event.message || '')]);
    }
  }), []);

  const selectedTotal = selectedGames.length + selectedEmulators.length + selectedRoms.length + selectedClips.length;
  const missingSelection = selectedTotal === 0;
  const missingDestination = !destination;
  const startDisabled = backingUp || missingSelection || missingDestination;
  const retention = settings?.retention || { mode: 'count', keep: 3 };
  const retentionLabel = retention.mode === 'all'
    ? 'Keeping all versions'
    : retention.keep === 1
      ? 'Keeping only the latest version'
      : `Keeping the latest ${retention.keep} versions`;

  async function toggleDeepVerify(checked: boolean) {
    setDeepVerify(checked);
    try {
      const updated = await huskApi.updatePreferences({ backupDeepVerify: checked });
      onSettingsChange(updated);
      onMessage(checked ? 'Deep verification is on for new backups.' : 'Deep verification is off for new backups.');
    } catch (error) {
      setDeepVerify(!checked);
      onMessage(error instanceof Error ? error.message : 'Could not save the verification preference.', 'error');
    }
  }

  async function startBackup() {
    if (selectedTotal === 0) { onMessage('Select at least one game, emulator, ROM, or clip folder to back up.', 'error'); return; }
    if (selectedGames.length > 0 && !includeGame && !includeSaves) { onMessage('Choose game files, save data, or both.', 'error'); return; }
    if (!destination) { onMessage('Choose a backup destination on Home first.', 'error'); return; }
    setBackingUp(true);
    setLastResult(null);
    setLog([]);
    setProgress({ copiedBytes: 0, totalBytes: 0, copiedFiles: 0 });
    setStatus('Starting backup…');
    try {
      const result = await huskApi.startBackup({
        games: selectedGames,
        emulators: selectedEmulators,
        roms: selectedRoms,
        clips: selectedClips,
        includeGame,
        includeSaves,
        selectedSaves: includeSaves
          ? selectedGames.flatMap((game) => game.saves.filter((save) => save.selected !== false).map((save) => `${game.installPath}|${save.folder}`))
          : [],
        deepVerify,
      });
      setLastResult(result);
      onBackupFinished(result);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Backup failed.', 'error');
    } finally {
      setBackingUp(false);
      setStatus('');
    }
  }

  const percent = progress.totalBytes > 0 ? Math.min(100, (progress.copiedBytes / progress.totalBytes) * 100) : 0;

  return <div className="backup-panel">
    <header className="page-header">
      <div>
        <div className="eyebrow">Local copy</div>
        <h1>Back up</h1>
        <p>Copy selected games, emulators, ROMs, and clips into the Husk folder on your destination.</p>
      </div>
      <button type="button" className="button primary" onClick={() => void startBackup()} disabled={startDisabled}
        aria-describedby={!backingUp && (missingSelection || missingDestination) ? 'backup-disabled-help' : undefined}>
        {backingUp ? 'Backing up…' : `Back up ${selectedTotal || ''}`.trim()}
      </button>
    </header>

    {!backingUp && (missingSelection || missingDestination) && <div className="notice warn" id="backup-disabled-help" role="status">
      <strong>Back up needs a little setup</strong>
      <span>
        {missingSelection && missingDestination
          ? 'Select something to back up in Library, and choose a backup destination on Home.'
          : missingSelection
            ? 'Select at least one game, emulator, ROM, or clip folder in Library.'
            : 'Choose a backup destination folder on Home before starting a backup.'}
      </span>
      <span className="notice-actions">
        {missingSelection && <button type="button" className="lnk" onClick={onOpenLibrary}>Choose in Library</button>}
        {missingDestination && onOpenHome && <button type="button" className="lnk" onClick={onOpenHome}>Choose destination on Home</button>}
      </span>
    </div>}

    <section className="backup-summary-grid">
      <div className="card summary-action">
        <div>
          <span>{plural(selectedGames.length, 'game')}</span>
          <strong>{plural(selectedEmulators.length, 'emulator')}</strong>
          <small>{plural(selectedRoms.length, 'ROM', 'ROMs')} · {plural(selectedClips.length, 'clip folder')} selected</small>
        </div>
        <button type="button" className="button secondary" onClick={onOpenLibrary}>Choose in Library</button>
      </div>
      <div className="card retention-summary">
        <div>
          <span className="eyebrow">Versions &amp; retention</span>
          <strong>{retentionLabel}</strong>
          <small>
            {retention.mode === 'all'
              ? 'Changes apply after the next successful backup. Every successful backup adds a dated version until you remove old ones.'
              : 'Changes apply after the next successful backup; older unpinned versions are pruned only then. The current version is never deleted.'}
          </small>
        </div>
        <button type="button" className="button secondary" onClick={onOpenRetention}>Change retention</button>
      </div>
    </section>

    <div className="card backup-options">
      <label><input type="checkbox" checked={includeGame} disabled={backingUp} onChange={() => setIncludeGame((value) => !value)} /> Game files</label>
      <label><input type="checkbox" checked={includeSaves} disabled={backingUp} onChange={() => setIncludeSaves((value) => !value)} /> Save folders</label>
      <label title="Hash every copied file with SHA-256. Slower, but lets Verify catch silent corruption.">
        <input type="checkbox" checked={deepVerify} disabled={backingUp} onChange={(event) => void toggleDeepVerify(event.target.checked)} /> Deep verify new backups (SHA-256)
      </label>
      <span className="backup-destination" title={destination}>Destination: {destination || 'not set'}</span>
    </div>

    <div className="card backup-selection">
      <span><b>{selectedGames.length}</b> {pluralWord(selectedGames.length, 'game')}</span>
      <span><b>{selectedEmulators.length}</b> {pluralWord(selectedEmulators.length, 'emulator')}</span>
      <span><b>{selectedRoms.length}</b> {pluralWord(selectedRoms.length, 'ROM', 'ROMs')}</span>
      <span><b>{selectedClips.length}</b> {pluralWord(selectedClips.length, 'clip folder')}</span>
      <small>Tick covers in Library (including the Clips tab) to change this selection.</small>
    </div>

    {backingUp && <div className="progress-panel card">
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><i style={{ width: `${percent}%` }} /></div>
      <div className="progress-copy"><strong>{paused ? 'Paused' : (status || 'Working…')}</strong><span>{formatBytes(progress.copiedBytes)} of {formatBytes(progress.totalBytes)} · {plural(progress.copiedFiles, 'file')}</span></div>
      <div className="actions">
        <button type="button" className="button secondary" onClick={() => { void huskApi.pauseBackup(!paused); }}>{paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="button secondary" onClick={() => { void huskApi.cancelBackup(); }}>Cancel</button>
      </div>
    </div>}

    {lastResult && !backingUp && <div className={`card result-banner ${lastResult.problems.length ? 'warn' : 'good'}`}>
      <strong>{lastResult.cancelled ? `Backup cancelled — ${plural(lastResult.ok, 'item')} completed` : `Backed up ${plural(lastResult.ok, 'item')}`}{lastResult.problems.length ? ` · ${plural(lastResult.problems.length, 'problem')}` : ''}</strong>
      <span>{lastResult.problems.length ? lastResult.problems.slice(0, 6).join(', ') : `Stored in ${lastResult.vault}`}</span>
      <small>{formatBytes(lastResult.copiedBytes)} copied · {plural(lastResult.copiedFiles, 'file')}{lastResult.skipped ? ` · ${lastResult.skipped} skipped` : ''}</small>
    </div>}

    {log.length > 0 && <pre className="backup-log" aria-label="Backup log">{log.slice(-14).join('\n')}</pre>}
  </div>;
}
