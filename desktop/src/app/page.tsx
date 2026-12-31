'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityView } from '@/components/activity-view';
import { AppSidebar, type AppPage } from '@/components/app-sidebar';
import { BackupsView, type BackupsTab } from '@/components/backups-view';
import { DriveCard } from '@/components/drive-card';
import { LibraryView } from '@/components/library-view';
import { NotificationsPanel, ToastStack, type HuskToast } from '@/components/notifications-view';
import { SettingsView, type SettingsTab } from '@/components/settings-view';
import { WindowTitleBar } from '@/components/title-bar';
import { clearArtCache } from '@/lib/art-cache';
import { huskApi } from '@/lib/husk-api';
import { emulatorKey, emptySelection, toggleMany, toggleSet, type LibrarySelection } from '@/lib/library';
import { plural } from '@/lib/plural';

type Page = AppPage;
type LibraryKind = 'games' | 'emulators' | 'roms' | 'clips';
type SaveKind = 'games' | 'emulators';

const pages: Page[] = ['home', 'library', 'backups', 'activity', 'settings'];
const pageTitles: Record<Page, string> = {
  home: 'Home',
  library: 'Library',
  backups: 'Backups',
  activity: 'Activity',
  settings: 'Settings',
};

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value < 0) return 'Unavailable';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let amount = value;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index++; }
  return `${amount.toFixed(index ? 1 : 0)} ${units[index]}`;
}

function formatWhen(value: string) {
  if (!value) return 'Not yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface TransientStatus {
  id: string;
  text: string;
  kind?: 'info' | 'success' | 'error';
}

function StatusGlyph({ kind }: { kind?: TransientStatus['kind'] }) {
  if (kind === 'success') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 6.5" /></svg>;
  if (kind === 'error') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5v7.5M12 17.5h.01" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></svg>;
}

function CloseGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>;
}

export default function Home() {
  const [page, setPage] = useState<Page>('home');
  const [backupsTab, setBackupsTab] = useState<BackupsTab>('backup');
  const [settingsTabRequest, setSettingsTabRequest] = useState<SettingsTab | null>(null);
  const [drives, setDrives] = useState<HuskDrive[]>([]);
  const [settings, setSettings] = useState<HuskSettings | null>(null);
  const [appInfo, setAppInfo] = useState({ name: 'Husk', version: '' });
  const [admin, setAdmin] = useState(false);
  const [notifications, setNotifications] = useState<HuskNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toasts, setToasts] = useState<HuskToast[]>([]);
  const [transient, setTransient] = useState<TransientStatus | null>(null);
  const transientTimer = useRef<number | null>(null);
  const toastTimers = useRef<Map<string, number>>(new Map());
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<{ kind: 'backup' | 'restore'; running: boolean; paused: boolean } | null>(null);
  const [backups, setBackups] = useState<HuskBackup[]>([]);
  const [backupsLoaded, setBackupsLoaded] = useState(false);
  const [backupsBusy, setBackupsBusy] = useState(false);
  const backupsBusyRef = useRef(false);
  const [activity, setActivity] = useState<string[]>([]);
  const activityBufferRef = useRef<string[]>([]);
  const [logPath, setLogPath] = useState('');
  const [library, setLibrary] = useState<HuskScanResult | null>(null);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [scanStage, setScanStage] = useState('');
  const [scanCached, setScanCached] = useState(false);
  const [scannedAt, setScannedAt] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [selection, setSelection] = useState<LibrarySelection>(emptySelection);
  const [pageAnnouncement, setPageAnnouncement] = useState('');
  const contentRef = useRef<HTMLElement | null>(null);
  const pageRef = useRef<Page>(page);
  pageRef.current = page;
  const userNavigatedRef = useRef(false);
  const pendingSearchFocusRef = useRef(false);

  const destination = settings?.destination || '';
  const selectedDrive = useMemo(() => drives.find((drive) => drive.root.toUpperCase() === destination.toUpperCase()), [drives, destination]);
  const selectedGames = useMemo(() => (library?.games || []).filter((game) => selection.games.has(game.installPath)), [library?.games, selection.games]);
  const selectedEmulators = useMemo(() => (library?.emulators || []).filter((emulator) => selection.emulators.has(emulatorKey(emulator))), [library?.emulators, selection.emulators]);
  const selectedRoms = useMemo(() => (library?.roms || []).filter((rom) => selection.roms.has(rom.path)), [library?.roms, selection.roms]);
  const selectedClips = useMemo(() => (library?.clips || []).filter((clip) => selection.clips.has(clip.folder)), [library?.clips, selection.clips]);
  const unreadCount = useMemo(() => notifications.filter((entry) => !entry.read).length, [notifications]);
  const counts = useMemo(() => ({
    games: library?.games.length || 0,
    emulators: library?.emulators.length || 0,
    roms: library?.roms.length || 0,
    clips: library?.clips.length || 0,
  }), [library]);
  const selectedTotal = selectedGames.length + selectedEmulators.length + selectedRoms.length + selectedClips.length;

  function clearToastTimer(id: string) {
    const timer = toastTimers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimers.current.delete(id);
    }
  }

  function dismissToast(id: string) {
    clearToastTimer(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }

  function pushToast(toast: Omit<HuskToast, 'id'>) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((current) => [...current.slice(-3), { ...toast, id }]);
    const timer = window.setTimeout(() => {
      toastTimers.current.delete(id);
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 6500);
    toastTimers.current.set(id, timer);
  }

  function setMessage(value: string, kind = 'info') {
    if (!value) return;
    pushToast({ kind, message: value });
  }

  function showTransient(text: string, kind: TransientStatus['kind'] = 'info') {
    if (!text) return;
    if (transientTimer.current !== null) window.clearTimeout(transientTimer.current);
    setTransient({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, kind });
    transientTimer.current = window.setTimeout(() => {
      setTransient(null);
      transientTimer.current = null;
    }, 4500);
  }

  function dismissTransient() {
    if (transientTimer.current !== null) {
      window.clearTimeout(transientTimer.current);
      transientTimer.current = null;
    }
    setTransient(null);
  }

  useEffect(() => () => {
    if (transientTimer.current !== null) window.clearTimeout(transientTimer.current);
    for (const timer of toastTimers.current.values()) window.clearTimeout(timer);
    toastTimers.current.clear();
  }, []);

  function navigate(next: Page, options?: { backupsTab?: BackupsTab; settingsTab?: SettingsTab }) {
    if (next !== page) userNavigatedRef.current = true;
    setPage(next);
    dismissTransient();
    setNotificationsOpen(false);
    setScanStage('');
    if (next === 'backups' && options?.backupsTab) setBackupsTab(options.backupsTab);
    setSettingsTabRequest(next === 'settings' ? (options?.settingsTab || null) : null);
    // Only lastPage changed; keep the local settings object so unrelated
    // settings screens do not re-render just because navigation was persisted.
    huskApi.updatePreferences({ lastPage: next }).catch(() => {});
  }

  function focusLibrarySearch() {
    const input = contentRef.current?.querySelector<HTMLInputElement>('input[data-search-input]');
    if (!input) return false;
    input.focus({ preventScroll: true });
    input.select();
    return true;
  }

  const hasSettings = settings !== null;
  useEffect(() => {
    // Static metadata can re-assert the build-time "Husk" title during initial
    // hydration after the first page effect runs; re-apply once state is ready.
    if (!hasSettings) return;
    document.title = `${pageTitles[page]} — Husk`;
  }, [hasSettings, page]);

  useEffect(() => {
    document.title = `${pageTitles[page]} — Husk`;
    if (!userNavigatedRef.current) return;
    userNavigatedRef.current = false;
    window.scrollTo(0, 0);
    if (pendingSearchFocusRef.current) {
      pendingSearchFocusRef.current = false;
      if (focusLibrarySearch()) {
        setPageAnnouncement('Library search focused');
        return;
      }
    }
    const heading = contentRef.current?.querySelector<HTMLElement>('.page-header h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    setPageAnnouncement(`${pageTitles[page]} page`);
  }, [page]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || !event.ctrlKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, select, textarea, [contenteditable="true"]')) return;
      if (document.querySelector('.dialog-veil, .modal, .clip-veil, #veil.on')) return;
      const key = event.key.toLowerCase();
      if (key === 'f' && !event.shiftKey) {
        event.preventDefault();
        setNotificationsOpen(false);
        if (page === 'library') {
          if (!focusLibrarySearch()) window.requestAnimationFrame(() => { focusLibrarySearch(); });
          return;
        }
        pendingSearchFocusRef.current = true;
        navigate('library');
        return;
      }
      if (!event.shiftKey && /^[1-5]$/.test(event.key)) {
        event.preventDefault();
        const next = pages[Number(event.key) - 1];
        if (next) navigate(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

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
        const startup = prefs?.startupPage === 'remember' ? prefs?.lastPage : prefs?.startupPage;
        if (startup && pages.includes(startup as Page)) setPage(startup as Page);
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Could not connect to the local backend.', 'error'));
    huskApi.listNotifications().then((list) => { if (live) setNotifications(list); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const theme = settings?.preferences?.theme;
    document.documentElement.dataset.theme = theme === 'obsidian' || theme === 'alabaster' ? theme : 'dark';
  }, [settings?.preferences?.theme]);

  useEffect(() => huskApi.onEvent((event) => {
    if (event.event === 'notification') {
      const entry = event.notification as HuskNotification | undefined;
      if (entry && entry.id) {
        setNotifications((current) => [entry, ...current.filter((item) => item.id !== entry.id)]);
        pushToast({ kind: entry.kind, title: entry.title, message: entry.message });
      }
    } else if (event.event === 'scan-progress') {
      setScanStage(String(event.stage || ''));
    } else if (event.event === 'job-state') {
      const jobKind = event.job === 'restore' ? 'restore' : 'backup';
      if (event.running) {
        setJob({ kind: jobKind, running: true, paused: !!event.paused });
      } else {
        setJob((current) => (current && current.kind === jobKind ? null : current));
        if (jobKind === 'backup' || jobKind === 'restore') setBackupsLoaded(false);
      }
    } else if (event.event === 'log') {
      // Buffer log lines while Activity is hidden so every log event does not
      // re-render the root app. Entering Activity fetches the full log once and
      // subsequent lines are pushed directly while it stays visible.
      const line = String(event.line || event.message || '');
      if (pageRef.current === 'activity') {
        setActivity((current) => [...current.slice(-400), line]);
      } else {
        activityBufferRef.current = [...activityBufferRef.current.slice(-399), line];
      }
    } else if (event.event === 'library-changed') {
      showTransient('Library folders changed. Rescan to pick up new items.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  useEffect(() => {
    if (page !== 'activity') return;
    huskApi.getLog()
      .then((res) => { activityBufferRef.current = []; setActivity(res.lines); setLogPath(res.path); })
      .catch(() => {
        if (activityBufferRef.current.length) {
          setActivity(activityBufferRef.current);
          activityBufferRef.current = [];
        }
      });
  }, [page]);

  useEffect(() => {
    if (page !== 'backups' || backupsLoaded) return;
    void rescanBackups(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, backupsLoaded]);

  useEffect(() => {
    if (page !== 'library' && page !== 'backups') return;
    if (!libraryLoaded) runScan(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, libraryLoaded]);

  async function refreshLog() {
    try {
      const res = await huskApi.getLog();
      activityBufferRef.current = [];
      setActivity(res.lines);
      setLogPath(res.path);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load the activity log.', 'error'); }
  }

  async function clearActivityLog() {
    try {
      const res = await huskApi.clearLog();
      activityBufferRef.current = [];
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
    else if (entry.action === 'open-restore') navigate('backups', { backupsTab: 'restore' });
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
      const found = `${plural(result.games.length, 'game')}, ${plural(result.emulators.length, 'emulator')}, ${plural(result.roms.length, 'ROM', 'ROMs')}, and ${plural(result.clips.length, 'clip folder')}`;
      const summary = result.cached
        ? `Loaded ${found} from the local scan cache.`
        : `Scanned ${found}.`;
      showTransient(summary, 'success');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Library scan failed.', 'error'); }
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
      showTransient(`Added ${folder}. Rescanning…`);
      await runScan(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add the folder.', 'error'); }
  }

  function openPath(value: string) {
    huskApi.openPath(value).then((error) => { if (error) setMessage(String(error)); }).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Could not open the path.'));
  }

  function showPath(value: string) {
    huskApi.showPath(value).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Could not show the file.'));
  }

  async function rescanBackups(force = false) {
    if (backupsBusyRef.current) return;
    backupsBusyRef.current = true;
    setBackupsBusy(true);
    if (!force) setBackupsLoaded(false);
    try {
      const found = await huskApi.findBackups();
      setBackups(found);
      setBackupsLoaded(true);
      if (!force) showTransient(`Found ${plural(found.length, 'backup item')}.`, 'success');
      else if (found.length >= 0 && backupsLoaded) showTransient(`Found ${plural(found.length, 'backup item')}.`, 'success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Backup search failed.', 'error');
      setBackupsLoaded(true);
    } finally {
      backupsBusyRef.current = false;
      setBackupsBusy(false);
    }
  }

  function handleBackupFinished(result: HuskBackupResult) {
    const summary = result.cancelled
      ? `Backup cancelled. ${plural(result.ok, 'item')} completed.`
      : `Backed up ${plural(result.ok, 'item')}${result.problems.length ? `, ${plural(result.problems.length, 'problem')}: ${result.problems.join(', ')}` : ''}. Location: ${result.vault}`;
    setMessage(summary, result.problems.length ? 'error' : 'info');
    if (!result.cancelled && result.ok > 0) {
      setSettings((current) => current ? { ...current, lastBackup: new Date().toLocaleString('sv-SE').slice(0, 16), lastInfo: plural(result.ok, 'item') } : current);
    }
    setBackupsLoaded(false);
  }

  function handleVersionsChanged(root: string, versions: HuskBackupVersion[]) {
    setBackups((current) => current.map((backup) => backup.directory === root
      ? {
        ...backup,
        versions,
        versionCount: versions.length,
        pinned: versions.some((version) => version.latest && version.pinned),
        size: versions.find((version) => version.latest)?.size ?? backup.size,
        complete: versions.find((version) => version.latest)?.complete ?? backup.complete,
      }
      : backup));
  }

  async function refreshDrives() {
    setBusy(true);
    try {
      setDrives(await huskApi.listDrives());
      showTransient('Drive list refreshed.', 'success');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Drive query failed.', 'error'); }
    finally { setBusy(false); }
  }

  async function saveDestination(value: string) {
    setBusy(true);
    try {
      await huskApi.setDestination(value);
      setSettings((current) => current ? { ...current, destination: value } : current);
      showTransient(`Destination set to ${value}`, 'success');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save the destination.', 'error'); }
    finally { setBusy(false); }
  }

  async function chooseDestination() {
    setBusy(true);
    try {
      const path = await huskApi.chooseDestination();
      if (path) {
        await huskApi.setDestination(path);
        setSettings((current) => current ? { ...current, destination: path } : current);
        showTransient(`Destination set to ${path}`, 'success');
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not select the destination.', 'error'); }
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

  const retentionLabel = settings?.retention.mode === 'all'
    ? 'Keep all versions'
    : settings?.retention.keep === 1
      ? 'Keep latest version only'
      : `Keep latest ${settings?.retention.keep ?? 3} versions`;
  const firstBackupDone = !!settings?.lastBackup;

  return <>
    <WindowTitleBar
      unreadCount={unreadCount}
      notificationsOpen={notificationsOpen}
      onToggleNotifications={() => setNotificationsOpen((open) => !open)}
    />
    <main className="app-shell">
      <AppSidebar
        page={page}
        onNavigate={(next) => navigate(next)}
        job={job}
        onViewJob={() => navigate('backups', { backupsTab: job?.kind === 'restore' ? 'restore' : 'backup' })}
      />

      <section className="content" ref={contentRef}>
        <div className="sr-only" role="status" aria-live="polite">{pageAnnouncement}</div>
        {transient && <div key={transient.id} className={`transient-bar kind-${transient.kind || 'info'}`} role="status">
          <span className="transient-icon" aria-hidden="true"><StatusGlyph kind={transient.kind} /></span>
          <span className="transient-text">{transient.text}</span>
          <button type="button" className="transient-close" aria-label="Dismiss status" title="Dismiss status" onClick={dismissTransient}><CloseGlyph /></button>
        </div>}

        {page === 'home' ? <>
          <header className="page-header">
            <div><div className="eyebrow">Your local library</div><h1>Home</h1><p>Keep games, saves, emulators, ROMs, and recordings safe in one place.</p></div>
          </header>
          <section className="hero card">
            <div className="hero-copy">
              <span className="status-pill"><i />{!destination ? 'Setup required' : !firstBackupDone ? 'Ready for your first backup' : 'Destination selected'}</span>
              <h2>{!destination ? 'Choose where backups should live' : 'Your backup destination is ready'}</h2>
              <p>{destination || 'Select an internal drive, external disk, or network folder.'}</p>
              {destination && !firstBackupDone && <p className="hero-meta">
                Next: {selectedTotal > 0 ? `review and run your first backup of ${plural(selectedTotal, 'selected item')}.` : 'choose what to include in Library, then run your first backup.'}
              </p>}
              {firstBackupDone && settings?.lastBackup && <p className="hero-meta">
                Last backup: {formatWhen(settings.lastBackup)}{settings.lastInfo ? ` · ${settings.lastInfo}` : ''} · Next: back up new changes or restore an older version.
              </p>}
            </div>
            <div className="hero-actions">
              {!destination ? <>
                <button type="button" className="button primary" onClick={() => void chooseDestination()} disabled={busy}>{busy ? 'Working…' : 'Choose folder'}</button>
                <button type="button" className="button secondary" onClick={() => navigate('backups', { backupsTab: 'backup' })}>Go to Backups</button>
              </> : !firstBackupDone ? <>
                {selectedTotal > 0
                  ? <button type="button" className="button primary" onClick={() => navigate('backups', { backupsTab: 'backup' })}>Back up selected items</button>
                  : <button type="button" className="button primary" onClick={() => navigate('library')}>Choose items in Library</button>}
                {selectedTotal > 0 && <button type="button" className="button secondary" onClick={() => navigate('library')}>Open Library</button>}
                <button type="button" className="button secondary" onClick={() => void chooseDestination()} disabled={busy}>Change folder</button>
              </> : <>
                <button type="button" className="button primary" onClick={() => navigate('backups', { backupsTab: 'backup' })}>Go to Backups</button>
                <button type="button" className="button secondary" onClick={() => void chooseDestination()} disabled={busy}>Change folder</button>
              </>}
            </div>
          </section>

          {settings && !firstBackupDone && <div className="setup-hint card" aria-label="First backup setup">
            <div className="setup-hint-head"><strong>First backup setup</strong><span className="muted">Three quick steps; you can jump ahead anytime.</span></div>
            <ol className="setup-steps">
              <li className={destination ? 'done' : 'current'} aria-current={!destination ? 'step' : undefined}>
                <span className="setup-step-num" aria-hidden="true">{destination ? '✓' : '1'}</span>
                <div><strong>Choose a destination</strong><small>{destination || 'Pick a drive or folder for backups.'}</small></div>
              </li>
              <li className={selectedTotal > 0 ? 'done' : destination ? 'current' : ''} aria-current={destination && selectedTotal === 0 ? 'step' : undefined}>
                <span className="setup-step-num" aria-hidden="true">{selectedTotal > 0 ? '✓' : '2'}</span>
                <div><strong>Select items in Library</strong><small>{selectedTotal > 0 ? plural(selectedTotal, 'selected item') : 'Games, emulators, ROMs, and clips.'}</small></div>
              </li>
              <li className={destination && selectedTotal > 0 ? 'current' : ''} aria-current={destination && selectedTotal > 0 ? 'step' : undefined}>
                <span className="setup-step-num" aria-hidden="true">3</span>
                <div><strong>Run your first backup</strong><small>Open Backups and choose Back up.</small></div>
              </li>
            </ol>
          </div>}

          <div className="home-quick-grid">
            <button type="button" className="card quick-tile" onClick={() => navigate('backups', { backupsTab: 'backup' })}>
              <strong>Back up</strong><span>Tick items in Library, then copy a new version.</span>
            </button>
            <button type="button" className="card quick-tile" onClick={() => navigate('backups', { backupsTab: 'restore' })}>
              <strong>Restore</strong><span>Pick components and versions, preview changes, then restore.</span>
            </button>
            <button type="button" className="card quick-tile" onClick={() => navigate('settings', { settingsTab: 'retention' })}>
              <strong>{retentionLabel}</strong><span>Change how many versions Husk keeps per item.</span>
            </button>
          </div>

          <section className="section-head"><div><h2>Available drives</h2><p>Choose a local or removable drive as the destination.</p></div><button type="button" className="button secondary" onClick={() => void refreshDrives()} disabled={busy}>Refresh</button></section>
          <div className="drive-grid">
            {drives.filter((drive) => drive.ready).map((drive) => <DriveCard key={drive.root} drive={drive}
              selected={selectedDrive?.root.toUpperCase() === drive.root.toUpperCase()} disabled={busy}
              formatBytes={formatBytes} onSelect={() => void saveDestination(drive.root)} />)}
            {drives.filter((drive) => drive.ready).length === 0 && <div className="empty card">No ready fixed or removable drives were found.</div>}
          </div>

          <section className="section-head lower"><div><h2>Library summary</h2><p>Games, emulators, ROMs, and clips are scanned locally.</p></div><button type="button" className="button secondary" onClick={() => navigate('library')}>Open Library</button></section>
          <div className="summary-grid">
            <button type="button" className="summary card summary-button" onClick={() => navigate('library')}><span>PC games</span><strong>{libraryLoaded ? counts.games : '—'}</strong><small>{libraryLoaded ? 'Detected games' : 'Open Library to scan'}</small></button>
            <button type="button" className="summary card summary-button" onClick={() => navigate('library')}><span>Emulators</span><strong>{libraryLoaded ? counts.emulators : '—'}</strong><small>{libraryLoaded ? 'Programs and settings' : 'Open Library to scan'}</small></button>
            <button type="button" className="summary card summary-button" onClick={() => navigate('library')}><span>ROMs</span><strong>{libraryLoaded ? counts.roms : '—'}</strong><small>{libraryLoaded ? 'Across all consoles' : 'Open Library to scan'}</small></button>
            <button type="button" className="summary card summary-button" onClick={() => navigate('library')}><span>Clip folders</span><strong>{libraryLoaded ? counts.clips : '—'}</strong><small>{libraryLoaded ? 'Recordings and screenshots' : 'Open Library to scan'}</small></button>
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
          onRescan={() => void runScan(true)}
          onAddFolder={(kind) => void addLibraryFolder(kind)}
          onToggleSave={toggleSave}
          onAddItemFolder={addItemFolder}
          onOpenPath={openPath}
          onShowPath={showPath}
          onMessage={(message) => setMessage(message, 'error')}
        /> : page === 'backups' ? <BackupsView
          tab={backupsTab}
          onTabChange={setBackupsTab}
          selectedGames={selectedGames}
          selectedEmulators={selectedEmulators}
          selectedRoms={selectedRoms}
          selectedClips={selectedClips}
          destination={destination}
          settings={settings}
          formatBytes={formatBytes}
          onMessage={setMessage}
          onSettingsChange={setSettings}
          onOpenLibrary={() => navigate('library')}
          onOpenRetention={() => navigate('settings', { settingsTab: 'retention' })}
          onOpenHome={() => navigate('home')}
          onBackupFinished={handleBackupFinished}
          backups={backups}
          backupsLoaded={backupsLoaded}
          backupsBusy={backupsBusy}
          onRescanBackups={() => rescanBackups(false)}
          onVersionsChanged={handleVersionsChanged}
        /> : page === 'activity' ? <>
          <header className="page-header"><div><div className="eyebrow">Local activity</div><h1>Activity</h1><p>Recent Husk actions, backup and restore logs, and errors.</p></div></header>
          <ActivityView
            lines={activity}
            logPath={logPath}
            onRefresh={() => void refreshLog()}
            onClear={() => void clearActivityLog()}
            onOpenLogFolder={() => openDataFolder()}
          />
        </> : <>
          <header className="page-header"><div><div className="eyebrow">Husk desktop</div><h1>Settings</h1><p>Preferences, version retention, automatic backups, system tools, updates, and about.</p></div></header>
          <SettingsView
            settings={settings}
            admin={admin}
            appVersion={appInfo.version}
            appName={appInfo.name}
            requestedTab={settingsTabRequest}
            onOpenVersions={() => navigate('backups', { backupsTab: 'restore' })}
            onSettingsChange={setSettings}
            onSaveKey={async (key) => {
              try {
                const saved = await huskApi.saveGridKey(key);
                clearArtCache();
                setSettings(saved);
                setMessage('Cover art key saved.');
              } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save the key.', 'error'); }
            }}
            onClearArt={async () => {
              try {
                const result = await huskApi.clearArtCache();
                clearArtCache();
                setMessage(`Cleared cached art (${plural(result.removed, 'item')}).`);
              } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not clear cached art.', 'error'); }
            }}
            onOpenData={async () => { openDataFolder(); }}
            onAddFolder={async (kind) => { await addLibraryFolder(kind); }}
            onRemoveFolder={async (kind, folder) => {
              try {
                const folders = await huskApi.removeLibraryFolder(kind, folder);
                setSettings((current) => current ? { ...current, folders } : current);
                showTransient(`Removed ${folder} from scanning.`, 'success');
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
