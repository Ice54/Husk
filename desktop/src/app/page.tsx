'use client';

import { useEffect, useMemo, useState } from 'react';
import { ActivityView } from '@/components/activity-view';
import { AppSidebar, type AppPage } from '@/components/app-sidebar';
import { BackupList } from '@/components/backup-list';
import { BackupPicker } from '@/components/backup-picker';
import { ClipsView } from '@/components/clips-view';
import { DriveCard } from '@/components/drive-card';
import { LibraryView } from '@/components/library-view';
import { NotificationsPanel, ToastStack, type HuskToast } from '@/components/notifications-view';
import { SettingsView } from '@/components/settings-view';
import { WindowTitleBar } from '@/components/title-bar';
import { huskApi } from '@/lib/husk-api';
import { emulatorKey, emptySelection, toggleMany, toggleSet, type LibrarySelection } from '@/lib/library';

type Page = AppPage;
type LibraryKind = 'games' | 'emulators' | 'roms' | 'clips';
type SaveKind = 'games' | 'emulators';

const pages: Page[] = ['home', 'library', 'clips', 'backup', 'restore', 'activity', 'settings'];

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value < 0) return 'Unavailable';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let amount = value, index = 0;
  while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index++; }
  return `${amount.toFixed(index ? 1 : 0)} ${units[index]}`;
}

export default function Home() {
  const [page, setPage] = useState<Page>('home');
  const [drives, setDrives] = useState<HuskDrive[]>([]);
  const [settings, setSettings] = useState<HuskSettings | null>(null);
  const [appInfo, setAppInfo] = useState({ name: 'Husk', version: '' });
  const [admin, setAdmin] = useState(false);
  const [notifications, setNotifications] = useState<HuskNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toasts, setToasts] = useState<HuskToast[]>([]);
  const [busy, setBusy] = useState(false);
  const [backups, setBackups] = useState<HuskBackup[]>([]);
  const [backupsLoaded, setBackupsLoaded] = useState(false);
  const [selectedBackups, setSelectedBackups] = useState<Set<string>>(new Set());
  const [verification, setVerification] = useState<Record<string, HuskVerifyResult>>({});
  const [verifying, setVerifying] = useState(false);
  const [verifyProgress, setVerifyProgress] = useState('');
  const [restoreCustom, setRestoreCustom] = useState(false);
  const [restoreCustomDir, setRestoreCustomDir] = useState('');
  const [restorePrimary, setRestorePrimary] = useState(true);
  const [restoreData, setRestoreData] = useState(true);
  const [restoreSafety, setRestoreSafety] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState('');
  const [restoreReport, setRestoreReport] = useState('');
  const [restoreProgress, setRestoreProgress] = useState({ restoredBytes: 0, totalBytes: 0, restoredFiles: 0 });
  const [restoreLog, setRestoreLog] = useState<string[]>([]);
  const [backupPaused, setBackupPaused] = useState(false);
  const [restorePaused, setRestorePaused] = useState(false);
  const [activity, setActivity] = useState<string[]>([]);
  const [logPath, setLogPath] = useState('');
  const [library, setLibrary] = useState<HuskScanResult | null>(null);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [scanStage, setScanStage] = useState('');
  const [scanCached, setScanCached] = useState(false);
  const [scannedAt, setScannedAt] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [selection, setSelection] = useState<LibrarySelection>(emptySelection);
  const [includeGame, setIncludeGame] = useState(true);
  const [includeSaves, setIncludeSaves] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [backupStatus, setBackupStatus] = useState('');
  const [backupProgress, setBackupProgress] = useState({ copiedBytes: 0, totalBytes: 0, copiedFiles: 0 });
  const [backupLog, setBackupLog] = useState<string[]>([]);
  const destination = settings?.destination || '';
  const selectedDrive = useMemo(() => drives.find((drive) => drive.root.toUpperCase() === destination.toUpperCase()), [drives, destination]);
  const games = library?.games || [];
  const selectedGames = games.filter((game) => selection.games.has(game.installPath));
  const selectedEmulators = (library?.emulators || []).filter((emulator) => selection.emulators.has(emulatorKey(emulator)));
  const selectedRoms = (library?.roms || []).filter((rom) => selection.roms.has(rom.path));
  const selectedClips = (library?.clips || []).filter((clip) => selection.clips.has(clip.folder));
  const selectedTotal = selectedGames.length + selectedEmulators.length + selectedRoms.length + selectedClips.length;
  const unreadCount = notifications.filter((entry) => !entry.read).length;

  function dismissToast(id: string) {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }

  function pushToast(toast: Omit<HuskToast, 'id'>) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((current) => [...current.slice(-3), { ...toast, id }]);
    window.setTimeout(() => dismissToast(id), 6000);
  }

  function setMessage(value: string, kind = 'info') {
    if (!value) return;
    pushToast({ kind, message: value });
  }

  function navigate(next: Page) {
    setPage(next);
    setNotificationsOpen(false);
    huskApi.updatePreferences({ lastPage: next })
      .then((updated) => setSettings(updated))
      .catch(() => {});
  }

  useEffect(() => {
    let live = true;
    Promise.all([huskApi.getState(), huskApi.listDrives()])
      .then(([state, found]) => {
        if (!live) return;
        const prefs = state.settings.preferences;
        setSettings(state.settings);
        setAppInfo({ name: state.name || 'Husk', version: state.version || '' });
        setAdmin(!!state.admin);
        setDrives(found);
        setIncludeGame(prefs?.backupIncludeGame !== false);
        setIncludeSaves(prefs?.backupIncludeSaves !== false);
        setRestoreSafety(prefs?.restoreSafety !== false);
        const startup = prefs?.startupPage === 'remember' ? prefs?.lastPage : prefs?.startupPage;
        if (startup && pages.includes(startup as Page)) setPage(startup as Page);
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Could not connect to the local backend.', 'error'));
    huskApi.listNotifications().then((list) => { if (live) setNotifications(list); }).catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!settings) return;
    setIncludeGame(settings.preferences.backupIncludeGame !== false);
    setIncludeSaves(settings.preferences.backupIncludeSaves !== false);
    setRestoreSafety(settings.preferences.restoreSafety !== false);
  }, [settings?.preferences.backupIncludeGame, settings?.preferences.backupIncludeSaves, settings?.preferences.restoreSafety]);

  useEffect(() => huskApi.onEvent((event) => {
    if (event.event === 'notification') {
      const entry = event.notification as HuskNotification | undefined;
      if (entry && entry.id) {
        setNotifications((current) => [entry, ...current.filter((item) => item.id !== entry.id)]);
        pushToast({ kind: entry.kind, title: entry.title, message: entry.message });
      }
    } else if (event.event === 'verification-progress') {
      const checked = Number(event.checked || 0);
      const missing = Number(event.missing || 0);
      const mismatched = Number(event.mismatched || 0);
      setVerifyProgress(`Checked ${checked} files · ${missing} missing · ${mismatched} size mismatches`);
    } else if (event.event === 'scan-progress') {
      setScanStage(String(event.stage || ''));
    } else if (event.event === 'backup-progress') {
      if (event.status) setBackupStatus(String(event.status));
      setBackupPaused(!!event.paused);
      setBackupProgress({
        copiedBytes: Number(event.copiedBytes || 0),
        totalBytes: Number(event.totalBytes || 0),
        copiedFiles: Number(event.copiedFiles || 0),
      });
    } else if (event.event === 'backup-log') {
      setBackupLog((current) => [...current.slice(-120), String(event.message || '')]);
    } else if (event.event === 'restore-progress') {
      if (event.status) setRestoreStatus(String(event.status));
      setRestorePaused(!!event.paused);
      setRestoreProgress({
        restoredBytes: Number(event.copiedBytes || 0),
        totalBytes: Number(event.totalBytes || 0),
        restoredFiles: Number(event.copiedFiles || 0),
      });
    } else if (event.event === 'restore-log') {
      setRestoreLog((current) => [...current.slice(-120), String(event.message || '')]);
    } else if (event.event === 'job-state') {
      if (event.job === 'backup') { setBackingUp(!!event.running); setBackupPaused(!!event.paused); }
      if (event.job === 'restore') { setRestoring(!!event.running); setRestorePaused(!!event.paused); }
    } else if (event.event === 'log') {
      setActivity((current) => [...current.slice(-400), String(event.line || event.message || '')]);
    } else if (event.event === 'library-changed') {
      setMessage('Library folders changed. Rescan to pick up new items.');
    }
  }), []);

  useEffect(() => {
    if (page !== 'activity') return;
    huskApi.getLog().then((res) => { setActivity(res.lines); setLogPath(res.path); }).catch(() => {});
  }, [page]);

  useEffect(() => {
    if (page !== 'restore' || backupsLoaded) return;
    huskApi.findBackups()
      .then((found) => { setBackups(found); setBackupsLoaded(true); setMessage(`Found ${found.length} backup item(s).`); })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Backup search failed.'));
  }, [page, backupsLoaded]);

  useEffect(() => {
    if (page !== 'library' && page !== 'backup' && page !== 'clips') return;
    if (!libraryLoaded) runScan(false);
  }, [page, libraryLoaded]);

  async function refreshLog() {
    try {
      const res = await huskApi.getLog();
      setActivity(res.lines);
      setLogPath(res.path);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load the activity log.', 'error'); }
  }

  async function clearActivityLog() {
    try {
      const res = await huskApi.clearLog();
      setActivity(res.lines);
      setLogPath(res.path);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not clear the activity log.', 'error'); }
  }

  function openDataFolder() {
    huskApi.openDataFolder()
      .then((error) => { if (error) setMessage(String(error), 'error'); })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Could not open the data folder.', 'error'));
  }

  function handleNotificationAction(entry: HuskNotification) {
    if (!entry.read) {
      huskApi.markNotificationRead(entry.id).then(setNotifications).catch(() => {});
    }
    if (entry.action === 'open-library') navigate('library');
    else if (entry.action === 'open-settings') navigate('settings');
    else if (entry.action === 'open-restore') navigate('restore');
    else if (entry.action === 'restart-admin') { setNotificationsOpen(false); void restartAsAdmin(); }
  }

  async function runScan(force: boolean) {
    setScanning(true);
    setScanStage(force ? 'Rescanning launchers, emulators, ROMs, and clips…' : 'Reading cached scan results…');
    try {
      const result = await huskApi.scanLibrary(force);
      setLibrary(result);
      setLibraryLoaded(true);
      setScanCached(result.cached);
      setScannedAt(result.scannedAt);
      setMessage(result.cached
        ? `Loaded ${result.games.length} game(s), ${result.emulators.length} emulator(s), ${result.roms.length} ROM(s), and ${result.clips.length} clip folder(s) from the local scan cache.`
        : `Scanned ${result.games.length} game(s), ${result.emulators.length} emulator(s), ${result.roms.length} ROM(s), and ${result.clips.length} clip folder(s).`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Library scan failed.'); }
    finally { setScanning(false); setScanStage(''); }
  }

  function toggleItem(kind: LibraryKind, key: string) {
    setSelection((current) => ({ ...current, [kind]: toggleSet(current[kind], key) }));
  }

  function toggleItems(kind: LibraryKind, keys: string[], on: boolean) {
    setSelection((current) => ({ ...current, [kind]: toggleMany(current[kind], keys, on) }));
  }

  function toggleSave(kind: SaveKind, key: string, index: number) {
    setLibrary((current) => {
      if (!current) return current;
      if (kind === 'games') {
        return {
          ...current,
          games: current.games.map((game) => game.installPath === key
            ? { ...game, saves: game.saves.map((save, at) => at === index ? { ...save, selected: save.selected === false } : save) }
            : game),
        };
      }
      return {
        ...current,
        emulators: current.emulators.map((emulator) => emulatorKey(emulator) === key
          ? { ...emulator, comps: emulator.comps.map((comp, at) => at === index ? { ...comp, selected: comp.selected === false } : comp) }
          : emulator),
      };
    });
  }

  function addItemFolder(kind: SaveKind, key: string, folder: string) {
    if (kind === 'games') {
      setLibrary((current) => current ? {
        ...current,
        games: current.games.map((game) => game.installPath === key
          ? { ...game, saves: [...game.saves, { folder, source: 'Added manually', selected: true }] }
          : game),
      } : current);
      return;
    }
    setLibrary((current) => {
      if (!current) return current;
      const emulators = current.emulators.map((emulator) => emulatorKey(emulator) === key
        ? { ...emulator, comps: [...emulator.comps, { label: 'Added manually', folder, exclude: [], selected: true, size: -1 }] }
        : emulator);
      huskApi.measurePath(folder)
        .then((size) => setLibrary((live) => live ? {
          ...live,
          emulators: live.emulators.map((emulator) => emulatorKey(emulator) === key
            ? { ...emulator, comps: emulator.comps.map((comp) => comp.folder === folder && comp.size === -1 ? { ...comp, size } : comp) }
            : emulator),
        } : live))
        .catch(() => { });
      return { ...current, emulators };
    });
  }

  async function addLibraryFolder(kind: HuskLibraryFolderKind) {
    const titles: Record<HuskLibraryFolderKind, string> = {
      games: "Select a game's install folder (any drive). Works for old games and anything the launchers don't know about.",
      emulators: 'Pick a folder that contains an emulator (it is searched a few levels deep)',
      roms: 'Pick a folder that contains your ROM collection',
      clips: 'Pick a folder with game recordings or screenshots',
    };
    try {
      const folder = await huskApi.chooseFolder(titles[kind]);
      if (!folder) return;
      await huskApi.addLibraryFolder(kind, folder);
      setMessage(`Added ${folder}. Rescanning…`);
      await runScan(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add the folder.'); }
  }

  function openPath(value: string) {
    huskApi.openPath(value).then((error) => { if (error) setMessage(String(error)); }).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Could not open the path.'));
  }

  function showPath(value: string) {
    huskApi.showPath(value).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Could not show the file.'));
  }

  async function startBackup() {
    if (selectedTotal === 0) { setMessage('Select at least one game, emulator, ROM, or clip folder to back up.'); return; }
    if (selectedGames.length > 0 && !includeGame && !includeSaves) { setMessage('Choose game files, save data, or both.'); return; }
    if (!destination) { setMessage('Choose a backup destination on Home first.'); return; }
    setBackingUp(true);
    setBackupLog([]);
    setBackupProgress({ copiedBytes: 0, totalBytes: 0, copiedFiles: 0 });
    setBackupStatus('Starting backup…');
    try {
      const result = await huskApi.startBackup({
        games: selectedGames,
        emulators: selectedEmulators,
        roms: selectedRoms,
        clips: selectedClips,
        includeGame,
        includeSaves,
        selectedSaves: includeSaves ? selectedGames.flatMap((game) => game.saves.filter((save) => save.selected !== false).map((save) => `${game.installPath}|${save.folder}`)) : [],
      });
      setBackupsLoaded(false);
      setMessage(result.cancelled
        ? `Backup cancelled. ${result.ok} item(s) completed.`
        : `Backed up ${result.ok} item(s)${result.problems.length ? `, ${result.problems.length} with problems: ${result.problems.join(', ')}` : ''}. Location: ${result.vault}`);
      if (!result.cancelled && result.ok > 0) {
        setSettings((current) => current ? { ...current, lastBackup: new Date().toLocaleString('sv-SE').slice(0, 16), lastInfo: `${result.ok} item(s)` } : current);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Backup failed.'); }
    finally { setBackingUp(false); setBackupStatus(''); }
  }

  async function rescanBackups() {
    setBusy(true);
    setBackupsLoaded(false);
    setSelectedBackups(new Set());
    setVerification({});
    try {
      const found = await huskApi.findBackups();
      setBackups(found);
      setBackupsLoaded(true);
      setMessage(`Found ${found.length} backup item(s).`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Backup search failed.'); }
    finally { setBusy(false); }
  }

  function toggleBackup(id: string) {
    setSelectedBackups((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function verifySelected() {
    const targets = backups.filter((backup) => selectedBackups.has(backup.id));
    if (targets.length === 0) { setMessage('Select at least one backup to verify.'); return; }
    setVerifying(true);
    setVerification({});
    try {
      for (const [index, backup] of targets.entries()) {
        setVerifyProgress(`Verifying ${index + 1} of ${targets.length}: ${backup.name}`);
        const result = await huskApi.verifyBackup(backup.directory);
        setVerification((current) => ({ ...current, [backup.id]: result }));
        setMessage(`${backup.name}: ${result.summary}`);
      }
      setVerifyProgress('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Verification failed.'); }
    finally { setVerifying(false); setVerifyProgress(''); }
  }

  async function chooseRestoreFolder() {
    try {
      const folder = await huskApi.chooseFolder('Restore into this folder (for Steam: a Steam library folder). Emulator settings in AppData always go back to their original place.');
      if (folder) setRestoreCustomDir(folder);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not select the restore folder.'); }
  }

  async function startRestore() {
    const targets = backups.filter((backup) => selectedBackups.has(backup.id));
    if (targets.length === 0) { setMessage('Select at least one backup to restore.'); return; }
    if (restoreCustom && !restoreCustomDir) { setMessage('Pick the folder to restore into, or choose "Put everything back where it was".'); return; }
    if (!restorePrimary && !restoreData) { setMessage('Choose game files, save data, or both.'); return; }
    if (settings?.preferences.confirmRestore !== false) {
      const prompt = restoreCustom
        ? `Restore ${targets.length} backup(s) into ${restoreCustomDir}? Existing files with the same names will be replaced.`
        : `Restore ${targets.length} backup(s) to their original locations? Existing files may be replaced.`;
      if (!window.confirm(prompt)) return;
    }
    setRestoring(true);
    setRestoreLog([]);
    setRestoreReport('');
    setRestoreStatus('Starting restore…');
    setRestoreProgress({ restoredBytes: 0, totalBytes: 0, restoredFiles: 0 });
    try {
      const result = await huskApi.startRestore({
        directories: targets.map((backup) => backup.directory),
        custom: restoreCustom,
        customDir: restoreCustom ? restoreCustomDir : '',
        includePrimary: restorePrimary,
        includeData: restoreData,
        safety: restoreSafety,
      });
      const notes = result.notes.map((note) => {
        if (note === 'steam') return 'Restart Steam completely so it picks up the games.';
        if (note.startsWith('steamlib:')) return `If ${note.slice(9)} isn't a library yet, add its folder in Steam > Settings > Storage.`;
        if (note === 'epic') return 'Close and reopen the Epic Games Launcher; if a game shows as not installed, use Install and point it at the restored folder.';
        if (note === 'other') return 'GOG / Ubisoft / EA / others: files are back, but the launcher may need you to locate or scan for the game once.';
        if (note === 'emu') return 'Emulator settings, saves and firmware were put back, so they should open already set up.';
        return note;
      });
      setMessage([
        result.cancelled
          ? `Restore cancelled. ${result.ok} item(s) completed.`
          : `Restored ${result.ok} item(s)${result.problems.length ? `, ${result.problems.length} with problems: ${result.problems.join(', ')}` : ''}.`,
        ...notes,
        result.safetyRoot ? `Existing data that was replaced was copied to ${result.safetyRoot} first.` : '',
      ].filter(Boolean).join(' '));
      setRestoreReport([
        result.cancelled
          ? `Restore cancelled. ${result.ok} item(s) completed.`
          : `Restored ${result.ok} item(s)${result.problems.length ? `, ${result.problems.length} with problems: ${result.problems.join(', ')}` : ''}.`,
        ...notes,
        result.safetyRoot ? `Existing data that was replaced was copied to ${result.safetyRoot} first.` : '',
      ].filter(Boolean).join(' '));
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Restore failed.'); }
    finally { setRestoring(false); setRestoreStatus(''); }
  }

  async function refreshDrives() {
    setBusy(true);
    try { setDrives(await huskApi.listDrives()); setMessage('Drive list refreshed.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Drive query failed.'); }
    finally { setBusy(false); }
  }

  async function saveDestination(value: string) {
    setBusy(true);
    try {
      await huskApi.setDestination(value);
      setSettings((current) => current ? { ...current, destination: value } : current);
      setMessage(`Destination set to ${value}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save the destination.'); }
    finally { setBusy(false); }
  }

  async function chooseDestination() {
    setBusy(true);
    try {
      const path = await huskApi.chooseDestination();
      if (path) {
        await huskApi.setDestination(path);
        setSettings((current) => current ? { ...current, destination: path } : current);
        setMessage(`Destination set to ${path}`);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not select the destination.'); }
    finally { setBusy(false); }
  }

  async function restartAsAdmin() {
    try {
      const result = await huskApi.restartAdmin();
      if (result.ok) setMessage('Restarting Husk as administrator…');
      else setMessage(result.error || 'Administrator permission was cancelled or not granted. Husk is still open.', 'error');
      return result;
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Could not restart as administrator.';
      setMessage(text, 'error');
      return { ok: false, error: text };
    }
  }

  const counts = {
    games: library?.games.length || 0,
    emulators: library?.emulators.length || 0,
    roms: library?.roms.length || 0,
    clips: library?.clips.length || 0,
  };

  return <>
    <WindowTitleBar
      unreadCount={unreadCount}
      notificationsOpen={notificationsOpen}
      onToggleNotifications={() => setNotificationsOpen((open) => !open)}
    />
    <main className="app-shell">
    <AppSidebar page={page} onNavigate={navigate} />

    <section className="content">
      {page === 'home' ? <>
        <header className="page-header"><div><div className="eyebrow">YOUR LOCAL LIBRARY</div><h1>Home</h1><p>Keep games, saves, emulators, ROMs, and recordings safe in one place.</p></div></header>
        <section className="hero card">
          <div className="hero-copy"><span className="status-pill"><i />{destination ? 'Destination selected' : 'Setup required'}</span><h2>{destination ? 'Your backup destination is ready' : 'Choose where backups should live'}</h2><p>{destination || 'Select an internal drive, external disk, or network folder.'}</p></div>
          <button className="button primary" onClick={chooseDestination} disabled={busy}>{destination ? 'Change folder' : 'Choose folder'}</button>
        </section>
        <section className="section-head"><div><h2>Available drives</h2><p>Choose a local or removable drive as the destination.</p></div><button className="button secondary" onClick={refreshDrives} disabled={busy}>Refresh</button></section>
        <div className="drive-grid">
          {drives.filter((drive) => drive.ready).map((drive) => <DriveCard key={drive.root} drive={drive}
            selected={selectedDrive?.root.toUpperCase() === drive.root.toUpperCase()} disabled={busy}
            formatBytes={formatBytes} onSelect={() => saveDestination(drive.root)} />)}
          {drives.filter((drive) => drive.ready).length === 0 && <div className="empty card">No ready fixed or removable drives were found.</div>}
        </div>
        <section className="section-head lower"><div><h2>Library summary</h2><p>Games, emulators, ROMs, and clips are scanned locally.</p></div></section>
        <div className="summary-grid">
          <div className="summary card"><span>PC games</span><strong>{libraryLoaded ? counts.games : '—'}</strong><small>{libraryLoaded ? 'Detected games' : 'Open Library to scan'}</small></div>
          <div className="summary card"><span>Emulators</span><strong>{libraryLoaded ? counts.emulators : '—'}</strong><small>{libraryLoaded ? 'Programs and settings' : 'Open Library to scan'}</small></div>
          <div className="summary card"><span>ROMs</span><strong>{libraryLoaded ? counts.roms : '—'}</strong><small>{libraryLoaded ? 'Across all consoles' : 'Open Library to scan'}</small></div>
          <div className="summary card"><span>Clip folders</span><strong>{libraryLoaded ? counts.clips : '—'}</strong><small>{libraryLoaded ? 'Recordings and screenshots' : 'Open Clips to scan'}</small></div>
        </div>
      </> : page === 'library' ? <LibraryView
        result={library}
        scanning={scanning}
        scanStage={scanStage}
        scanCached={scanCached}
        scannedAt={scannedAt}
        selection={selection}
        formatBytes={formatBytes}
        onToggle={toggleItem}
        onToggleMany={toggleItems}
        onRescan={() => runScan(true)}
        onAddFolder={addLibraryFolder}
        onToggleSave={toggleSave}
        onAddItemFolder={addItemFolder}
        onOpenPath={openPath}
        onShowPath={showPath}
        onMessage={setMessage}
      /> : page === 'clips' ? <ClipsView
        clips={library?.clips || []}
        scanning={scanning}
        scanStage={scanStage}
        formatBytes={formatBytes}
        selection={selection.clips}
        onToggle={(folder) => toggleItem('clips', folder)}
        onToggleMany={(folders, on) => toggleItems('clips', folders, on)}
        onRescan={() => runScan(true)}
        onAddFolder={() => addLibraryFolder('clips')}
        onOpenPath={openPath}
        onShowPath={showPath}
        onMessage={setMessage}
      /> : page === 'backup' ? <>
        <header className="page-header"><div><div className="eyebrow">LOCAL COPY</div><h1>Backup</h1><p>Copy selected games, emulators, ROMs, and clips into the Husk folder on your destination.</p></div><button className="button primary" onClick={startBackup} disabled={backingUp || selectedTotal === 0 || !destination}>Back up {selectedTotal || ''}</button></header>
        {!destination && <div className="notice"><strong>Destination required</strong><span>Choose a destination folder on Home before starting a backup.</span></div>}
        <div className="backup-options card">
          <label><input type="checkbox" checked={includeGame} disabled={backingUp} onChange={() => setIncludeGame((value) => !value)} /> Game files</label>
          <label><input type="checkbox" checked={includeSaves} disabled={backingUp} onChange={() => setIncludeSaves((value) => !value)} /> Save folders</label>
          <span className="backup-destination">Destination: {destination || 'not set'}</span>
        </div>
        <div className="backup-selection card">
          <span><b>{selectedGames.length}</b> game(s)</span>
          <span><b>{selectedEmulators.length}</b> emulator(s)</span>
          <span><b>{selectedRoms.length}</b> ROM(s)</span>
          <span><b>{selectedClips.length}</b> clip folder(s)</span>
          <small>Tick covers in the Library and Clips pages to change this selection.</small>
        </div>
        {backingUp && <div className="progress-panel card">
          <div className="meter"><i style={{ width: `${backupProgress.totalBytes > 0 ? Math.min(100, (backupProgress.copiedBytes / backupProgress.totalBytes) * 100) : 0}%` }} /></div>
          <div className="progress-copy"><strong>{backupPaused ? 'Paused' : (backupStatus || 'Working…')}</strong><span>{formatBytes(backupProgress.copiedBytes)} of {formatBytes(backupProgress.totalBytes)} • {backupProgress.copiedFiles} files</span></div>
          <div className="actions"><button className="button secondary" onClick={() => { void huskApi.pauseBackup(!backupPaused); }}>{backupPaused ? 'Resume' : 'Pause'}</button><button className="button secondary" onClick={() => { void huskApi.cancelBackup(); }}>Cancel</button></div>
        </div>}
        {backupLog.length > 0 && <pre className="backup-log">{backupLog.slice(-14).join('\n')}</pre>}
      </> : page === 'restore' ? <>
        <header className="page-header"><div><div className="eyebrow">PUT DATA BACK</div><h1>Restore</h1><p>Restore selected backups to their original places, or copy them into another folder.</p></div></header>
        <section className="section-head"><div><h2>Backup items</h2><p>New backups carry a compressed size inventory; legacy backups get basic checks.</p></div><div className="button-row">
          <button className="button secondary" onClick={rescanBackups} disabled={busy || verifying || restoring}>Rescan</button>
          <button className="button secondary" onClick={verifySelected} disabled={verifying || restoring || selectedBackups.size === 0}>Verify selected{selectedBackups.size ? ` (${selectedBackups.size})` : ''}</button>
          <button className="button primary" onClick={startRestore} disabled={restoring || verifying || selectedBackups.size === 0}>Restore selected{selectedBackups.size ? ` (${selectedBackups.size})` : ''}</button>
        </div></section>
        <div className="restore-options card">
          <div className="restore-targets">
            <label><input type="radio" name="restore-target" checked={!restoreCustom} disabled={restoring} onChange={() => setRestoreCustom(false)} /> Put everything back where it was</label>
            <label><input type="radio" name="restore-target" checked={restoreCustom} disabled={restoring} onChange={() => setRestoreCustom(true)} /> Restore into another folder</label>
          </div>
          {restoreCustom && <div className="restore-folder">
            <button className="button secondary" onClick={chooseRestoreFolder} disabled={restoring}>Choose folder</button>
            <span>{restoreCustomDir || 'No folder selected yet'}</span>
            <small>Steam games go into this library&apos;s steamapps folder; emulator settings in AppData always return to their original place.</small>
          </div>}
          <div className="backup-options">
            <label><input type="checkbox" checked={restorePrimary} disabled={restoring} onChange={() => setRestorePrimary((value) => !value)} /> Game files, emulator programs and ROMs</label>
            <label><input type="checkbox" checked={restoreData} disabled={restoring} onChange={() => setRestoreData((value) => !value)} /> Saves, settings, firmware and other data</label>
            <label><input type="checkbox" checked={restoreSafety} disabled={restoring} onChange={() => setRestoreSafety((value) => !value)} /> Safety copies of replaced data</label>
          </div>
        </div>
        {verifyProgress && <div className="progress-line">{verifyProgress}</div>}
        {restoring && <div className="progress-panel card">
          <div className="meter"><i style={{ width: `${restoreProgress.totalBytes > 0 ? Math.min(100, (restoreProgress.restoredBytes / restoreProgress.totalBytes) * 100) : 0}%` }} /></div>
          <div className="progress-copy"><strong>{restorePaused ? 'Paused' : (restoreStatus || 'Working…')}</strong><span>{formatBytes(restoreProgress.restoredBytes)} of {formatBytes(restoreProgress.totalBytes)} • {restoreProgress.restoredFiles} files</span></div>
          <div className="actions"><button className="button secondary" onClick={() => { void huskApi.pauseRestore(!restorePaused); }}>{restorePaused ? 'Resume' : 'Pause'}</button><button className="button secondary" onClick={() => { void huskApi.cancelRestore(); }}>Cancel</button></div>
        </div>}
        {restoreLog.length > 0 && <pre className="backup-log">{restoreLog.slice(-14).join('\n')}</pre>}
        <div className="notice"><strong>Overwrite and safety</strong><span>Files already in the destination are replaced by the backup copies. With safety copies on, existing saves and emulator settings are copied to Documents\Husk Restore Safety first. Verification compares per-file sizes, not file hashes.</span></div>
      </> : page === 'activity' ? <>
        <header className="page-header"><div><div className="eyebrow">LOCAL ACTIVITY</div><h1>Activity</h1><p>Recent Husk actions, backup and restore logs, and errors.</p></div></header>
        <ActivityView
          lines={activity}
          logPath={logPath}
          onRefresh={() => void refreshLog()}
          onClear={() => void clearActivityLog()}
          onOpenLogFolder={() => openDataFolder()}
        />
      </> : <>
        <header className="page-header"><div><div className="eyebrow">HUSK DESKTOP</div><h1>Settings</h1><p>Preferences, automatic backups, system tools, updates, and about.</p></div></header>
        <SettingsView
          settings={settings}
          admin={admin}
          appVersion={appInfo.version}
          appName={appInfo.name}
          onSettingsChange={setSettings}
          onSaveKey={async (key) => {
            try {
              const saved = await huskApi.saveGridKey(key);
              setSettings(saved);
              setMessage('Cover art key saved.');
            } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save the key.', 'error'); }
          }}
          onClearArt={async () => {
            try {
              const result = await huskApi.clearArtCache();
              setMessage(`Cleared cached art (${result.removed} item(s)).`);
            } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not clear cached art.', 'error'); }
          }}
          onOpenData={async () => { openDataFolder(); }}
          onAddFolder={addLibraryFolder}
          onRemoveFolder={async (kind, folder) => {
            try {
              const folders = await huskApi.removeLibraryFolder(kind, folder);
              setSettings((current) => current ? { ...current, folders } : current);
              setMessage(`Removed ${folder} from scanning.`);
            } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not remove the folder.', 'error'); }
          }}
          onRestartAdmin={restartAsAdmin}
        />
      </>}
    </section>
    </main>
    {notificationsOpen && <NotificationsPanel
      entries={notifications}
      onClose={() => setNotificationsOpen(false)}
      onMarkRead={(id) => { huskApi.markNotificationRead(id).then(setNotifications).catch(() => {}); }}
      onMarkAllRead={() => { huskApi.markAllNotificationsRead().then(setNotifications).catch(() => {}); }}
      onClear={() => { huskApi.clearNotifications().then(setNotifications).catch(() => {}); }}
      onAction={handleNotificationAction}
    />}
    <ToastStack toasts={toasts} onDismiss={dismissToast} />
  </>;
}
