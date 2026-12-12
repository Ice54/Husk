'use client';

import { useEffect, useMemo, useState } from 'react';
import { AppSidebar, type AppPage } from '@/components/app-sidebar';
import { BackupList } from '@/components/backup-list';
import { DriveCard } from '@/components/drive-card';
import { GameList } from '@/components/game-list';
import { huskApi } from '@/lib/husk-api';

type Page = AppPage;
const pageLabels: Record<Page, string> = { home: 'Home', library: 'Library', restore: 'Restore', activity: 'Activity', settings: 'Settings' };
const pageIcons: Record<Page, string> = { home: '⌂', library: '▦', restore: '↶', activity: '≋', settings: '⚙' };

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
  const [message, setMessage] = useState('Connecting to local Husk services…');
  const [busy, setBusy] = useState(false);
  const [backups, setBackups] = useState<HuskBackup[]>([]);
  const [backupsLoaded, setBackupsLoaded] = useState(false);
  const [selectedBackups, setSelectedBackups] = useState<Set<string>>(new Set());
  const [verification, setVerification] = useState<Record<string, HuskVerifyResult>>({});
  const [verifying, setVerifying] = useState(false);
  const [verifyProgress, setVerifyProgress] = useState('');
  const [games, setGames] = useState<HuskGame[]>([]);
  const [scanNotes, setScanNotes] = useState<string[]>([]);
  const [scanStage, setScanStage] = useState('');
  const [scanCached, setScanCached] = useState(false);
  const [scannedAt, setScannedAt] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [gamesLoaded, setGamesLoaded] = useState(false);
  const destination = settings?.destination || '';
  const selectedDrive = useMemo(() => drives.find((drive) => drive.root.toUpperCase() === destination.toUpperCase()), [drives, destination]);

  useEffect(() => {
    let live = true;
    Promise.all([huskApi.getState(), huskApi.listDrives()])
      .then(([state, found]) => {
        if (!live) return;
        setSettings(state.settings);
        setDrives(found);
        setMessage('Local Node bridge connected. Scanning, backup, and restore are not ported yet; backup verification is available in Restore.');
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Could not connect to the local backend.'));
    return () => { live = false; };
  }, []);

  useEffect(() => huskApi.onEvent((event) => {
    if (event.event === 'verification-progress') {
      const checked = Number(event.checked || 0);
      const missing = Number(event.missing || 0);
      const mismatched = Number(event.mismatched || 0);
      setVerifyProgress(`Checked ${checked} files · ${missing} missing · ${mismatched} size mismatches`);
    } else if (event.event === 'scan-progress') {
      setScanStage(String(event.stage || ''));
    }
  }), []);

  useEffect(() => {
    if (page !== 'restore' || backupsLoaded) return;
    huskApi.findBackups()
      .then((found) => { setBackups(found); setBackupsLoaded(true); setMessage(`Found ${found.length} backup item(s).`); })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Backup search failed.'));
  }, [page, backupsLoaded]);

  useEffect(() => {
    if (page !== 'library' || gamesLoaded) return;
    runScan(false);
  }, [page, gamesLoaded]);

  async function runScan(force: boolean) {
    setScanning(true);
    setScanStage(force ? 'Rescanning launchers and game folders…' : 'Reading cached scan results…');
    try {
      const result = await huskApi.scanGames(force);
      setGames(result.games);
      setScanNotes(result.notes);
      setScanCached(result.cached);
      setScannedAt(result.scannedAt);
      setGamesLoaded(true);
      setMessage(result.cached ? `Loaded ${result.games.length} game(s) from the local scan cache.` : `Scanned ${result.games.length} game(s).`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Game scan failed.'); }
    finally { setScanning(false); setScanStage(''); }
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

  async function chooseFolder() {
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

  return <main className="app-shell">
    <AppSidebar page={page} onNavigate={setPage} />

    <section className="content">
      {page === 'home' ? <>
        <header className="page-header"><div><div className="eyebrow">YOUR LOCAL LIBRARY</div><h1>Home</h1><p>Keep games, saves, and recordings safe in one place.</p></div><span className="version-pill">Next.js migration preview</span></header>
        <section className="hero card">
          <div className="hero-copy"><span className="status-pill"><i />{destination ? 'Destination selected' : 'Setup required'}</span><h2>{destination ? 'Your backup destination is ready' : 'Choose where backups should live'}</h2><p>{destination || 'Select an internal drive, external disk, or network folder.'}</p></div>
          <button className="button primary" onClick={chooseFolder} disabled={busy}>{destination ? 'Change folder' : 'Choose folder'}</button>
        </section>
        <section className="section-head"><div><h2>Available drives</h2><p>Choose a local or removable drive as the destination.</p></div><button className="button secondary" onClick={refreshDrives} disabled={busy}>Refresh</button></section>
        <div className="drive-grid">
          {drives.filter((drive) => drive.ready).map((drive) => <DriveCard key={drive.root} drive={drive}
            selected={selectedDrive?.root.toUpperCase() === drive.root.toUpperCase()} disabled={busy}
            formatBytes={formatBytes} onSelect={() => saveDestination(drive.root)} />)}
          {drives.filter((drive) => drive.ready).length === 0 && <div className="empty card">No ready fixed or removable drives were found.</div>}
        </div>
        <section className="section-head lower"><div><h2>Library summary</h2><p>These scanner services are still being ported from the C# app.</p></div></section>
        <div className="summary-grid">{['PC games', 'Emulators', 'ROMs', 'Clips'].map((label) => <div key={label} className="summary card"><span>{label}</span><strong>—</strong><small>Migration pending</small></div>)}</div>
        <div className="notice"><strong>Migration status</strong><span>The existing C# build remains the feature-complete Husk app. This Next.js/Electron target currently connects to local settings, folder selection, and drive discovery only.</span></div>
      </> : page === 'library' ? <>
        <header className="page-header"><div><div className="eyebrow">INSTALLED GAMES</div><h1>Library</h1><p>Steam, Epic, known game folders, Minecraft launchers, itch.io, and custom folders.</p></div><button className="button primary" onClick={() => runScan(true)} disabled={scanning}>Rescan</button></header>
        {scanStage && <div className="progress-line">{scanStage}</div>}
        <section className="section-head"><div><h2>{games.length} game{games.length === 1 ? '' : 's'}</h2><p>{scanCached ? 'Cached result' : 'Fresh scan'}{scannedAt ? ` · ${new Date(scannedAt).toLocaleString()}` : ''} · Save matching outside launcher folders, emulators, ROMs, and clips are still C#-only.</p></div></section>
        <GameList games={games} formatBytes={formatBytes} onOpen={(folder) => {
          huskApi.openPath(folder).then((error) => { if (error) setMessage(String(error)); }).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Could not open the folder.'));
        }} />
        {scanNotes.length > 0 && <div className="notice"><strong>Scan notes</strong>{scanNotes.slice(0, 6).map((note) => <span key={note}>{note}</span>)}</div>}
      </> : page === 'restore' ? <>
        <header className="page-header"><div><div className="eyebrow">READ-ONLY CHECK</div><h1>Restore</h1><p>Backups found on connected drives. Restore itself is not ported yet; verification is.</p></div></header>
        <section className="section-head"><div><h2>Backup items</h2><p>New backups carry a compressed size inventory; legacy backups get basic checks.</p></div><div className="button-row">
          <button className="button secondary" onClick={rescanBackups} disabled={busy || verifying}>Rescan</button>
          <button className="button primary" onClick={verifySelected} disabled={verifying || selectedBackups.size === 0}>Verify selected{selectedBackups.size ? ` (${selectedBackups.size})` : ''}</button>
        </div></section>
        {verifyProgress && <div className="progress-line">{verifyProgress}</div>}
        <BackupList backups={backups} selected={selectedBackups} verification={verification} verifying={verifying} formatBytes={formatBytes} onToggle={toggleBackup} />
        <div className="notice"><strong>Verification only</strong><span>Husk compares per-file sizes from the backup inventory. It does not hash file contents, and it never modifies the backup.</span></div>
      </> : <>
        <header className="page-header"><div><div className="eyebrow">HUSK DESKTOP</div><h1>{pageLabels[page]}</h1><p>Feature parity is being migrated incrementally.</p></div></header>
        <div className="placeholder card"><div className="placeholder-icon">{pageIcons[page]}</div><h2>{page === 'settings' ? 'Local settings bridge is connected' : `${pageLabels[page]} backend is not ported yet`}</h2><p>{page === 'settings' ? 'Destination persistence and the local settings file are handled by the Node process.' : 'Use the current C# Husk build for this function until the Node service has parity and has passed backup/restore testing.'}</p></div>
      </>}
      <footer className="status-bar"><span className="status-dot" />{message}</footer>
    </section>
  </main>;
}
