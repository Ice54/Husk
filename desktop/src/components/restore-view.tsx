'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { huskApi } from '@/lib/husk-api';
import { plural } from '@/lib/plural';

type RestorePreset = 'full' | 'saves' | 'game' | 'custom';

interface ConfirmPrompt {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (confirmed: boolean) => void;
}

const presetInfo: Array<{ id: RestorePreset; label: string; hint: string }> = [
  { id: 'full', label: 'Full backup', hint: 'Programs, game files, launcher manifests, and all data' },
  { id: 'saves', label: 'Saves & settings', hint: 'Saves, settings, firmware, and ROM saves only' },
  { id: 'game', label: 'Game files / primary', hint: 'Game files, emulator programs, ROM files, and manifests' },
  { id: 'custom', label: 'Custom', hint: 'Pick individual components below' },
];

function formatWhen(value: string) {
  if (!value) return 'Unknown date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function shortId(value: string) {
  if (!value) return '';
  if (value.length <= 18) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function fallbackVersion(backup: HuskBackup): HuskBackupVersion {
  return {
    id: 'latest',
    directory: backup.directory,
    date: backup.date,
    backupDate: backup.date,
    size: backup.size,
    complete: backup.complete,
    pinned: backup.pinned === true,
    latest: true,
    legacy: false,
    kind: backup.kind,
    name: backup.name,
    provider: backup.provider,
  };
}

function restoreNotes(notes: string[]) {
  return notes.map((note) => {
    if (note === 'steam') return 'Restart Steam completely so it picks up the games.';
    if (note.startsWith('steamlib:')) return `If ${note.slice(9)} isn't a library yet, add its folder in Steam > Settings > Storage.`;
    if (note === 'epic') return 'Close and reopen the Epic Games Launcher; if a game shows as not installed, use Install and point it at the restored folder.';
    if (note === 'other') return 'GOG / Ubisoft / EA / others: files are back, but the launcher may need you to locate or scan for the game once.';
    if (note === 'emu') return 'Emulator settings, saves and firmware were put back, so they should open already set up.';
    return note;
  });
}

export function RestoreView({
  backups,
  backupsLoaded,
  backupsBusy,
  onRescan,
  onVersionsChanged,
  settings,
  formatBytes,
  onMessage,
}: {
  backups: HuskBackup[];
  backupsLoaded: boolean;
  backupsBusy: boolean;
  onRescan: () => void | Promise<void>;
  onVersionsChanged: (root: string, versions: HuskBackupVersion[]) => void;
  settings: HuskSettings | null;
  formatBytes: (value: number) => string;
  onMessage: (message: string, kind?: string) => void;
}) {
  const [selectedRoots, setSelectedRoots] = useState<Set<string>>(new Set());
  const [versionByRoot, setVersionByRoot] = useState<Record<string, string>>({});
  const [versionOverrides, setVersionOverrides] = useState<Record<string, Record<string, string>>>({});
  const [componentSelection, setComponentSelection] = useState<Record<string, string[] | undefined>>({});
  const [versionMap, setVersionMap] = useState<Record<string, HuskBackupVersion[]>>({});
  const [catalog, setCatalog] = useState<Record<string, HuskRestorePlanComponent[]>>({});
  const [preset, setPreset] = useState<RestorePreset>('full');

  const [restoreCustom, setRestoreCustom] = useState(false);
  const [restoreCustomDir, setRestoreCustomDir] = useState('');
  const [conflictMode, setConflictMode] = useState<'merge' | 'replace'>('merge');
  const [safety, setSafety] = useState(settings?.preferences.restoreSafety !== false);
  const [clipCustom, setClipCustom] = useState(false);
  const [deleteAfterRestore, setDeleteAfterRestore] = useState(false);

  const [plan, setPlan] = useState<HuskRestorePlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');

  const [verification, setVerification] = useState<Record<string, HuskVerifyResult>>({});
  const [verifying, setVerifying] = useState(false);
  const [verifyProgress, setVerifyProgress] = useState('');
  const [deepVerify, setDeepVerify] = useState(false);

  const [restoring, setRestoring] = useState(false);
  const [restorePaused, setRestorePaused] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState('');
  const [restoreProgress, setRestoreProgress] = useState({ restoredBytes: 0, totalBytes: 0, restoredFiles: 0 });
  const [restoreLog, setRestoreLog] = useState<string[]>([]);
  const [result, setResult] = useState<HuskRestoreResult | null>(null);
  const [lastPayload, setLastPayload] = useState<HuskRestoreRequest | null>(null);
  const [confirmPrompt, setConfirmPrompt] = useState<ConfirmPrompt | null>(null);
  const reviewRef = useRef<HTMLElement | null>(null);

  const includePrimary = preset === 'full' || preset === 'game' || preset === 'custom';
  const includeData = preset === 'full' || preset === 'saves' || preset === 'custom';
  const confirmRestore = settings?.preferences.confirmRestore !== false;

  function askConfirm(prompt: Omit<ConfirmPrompt, 'resolve'>): Promise<boolean> {
    return new Promise((resolve) => setConfirmPrompt({ ...prompt, resolve }));
  }

  function answerConfirm(confirmed: boolean) {
    const pending = confirmPrompt;
    setConfirmPrompt(null);
    pending?.resolve(confirmed);
  }

  useEffect(() => {
    if (!settings) return;
    setSafety(settings.preferences.restoreSafety !== false);
  }, [settings?.preferences.restoreSafety]);

  useEffect(() => {
    setVersionMap((current) => {
      const next = { ...current };
      let changed = false;
      for (const backup of backups) {
        if (Array.isArray(backup.versions) && backup.versions.length > 0) {
          next[backup.directory] = backup.versions;
          changed = true;
        } else if (!next[backup.directory]) {
          next[backup.directory] = [fallbackVersion(backup)];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [backups]);

  useEffect(() => {
    setSelectedRoots((current) => {
      if (current.size === 0) return current;
      const valid = new Set(backups.map((backup) => backup.directory));
      const next = new Set(Array.from(current).filter((root) => valid.has(root)));
      return next.size === current.size ? current : next;
    });
  }, [backups]);

  useEffect(() => huskApi.onEvent((event) => {
    if (event.event === 'verification-progress') {
      const checked = Number(event.checked || 0);
      const missing = Number(event.missing || 0);
      const mismatched = Number(event.mismatched || 0);
      setVerifyProgress(`Checked ${checked} files · ${missing} missing · ${mismatched} size mismatches`);
    } else if (event.event === 'restore-progress') {
      if (event.status) setRestoreStatus(String(event.status));
      setRestorePaused(!!event.paused);
      setRestoreProgress({
        restoredBytes: Number(event.copiedBytes || 0),
        totalBytes: Number(event.totalBytes || 0),
        restoredFiles: Number(event.copiedFiles || 0),
      });
    } else if (event.event === 'restore-log') {
      setRestoreLog((current) => [...current.slice(-150), String(event.message || '')]);
    } else if (event.event === 'job-state' && event.job === 'restore') {
      setRestorePaused(!!event.paused);
      if (!event.running) setRestoring(false);
    }
  }), []);

  function versionsFor(root: string): HuskBackupVersion[] {
    if (versionMap[root]?.length) return versionMap[root];
    const backup = backups.find((entry) => entry.directory === root);
    return backup ? [fallbackVersion(backup)] : [];
  }

  function selectedVersionFor(root: string) {
    const backup = backups.find((entry) => entry.directory === root);
    const versions = versionsFor(root);
    const chosen = versionByRoot[root];
    if (chosen && versions.some((version) => version.directory === chosen)) return chosen;
    const latest = versions.find((version) => version.latest);
    return latest?.directory || backup?.directory || root;
  }

  function componentSelected(root: string, component: HuskRestorePlanComponent) {
    const explicit = componentSelection[root];
    if (Array.isArray(explicit)) return explicit.includes(component.id);
    return component.category === 'primary' ? includePrimary : includeData;
  }

  function buildPayload(): HuskRestoreRequest {
    const selections: HuskRestoreSelection[] = Array.from(selectedRoots).map((root) => {
      const version = selectedVersionFor(root);
      const explicit = componentSelection[root];
      return {
        root,
        version,
        components: Array.isArray(explicit) ? explicit : null,
        versionOverrides: versionOverrides[root] || {},
        includePrimary,
        includeData,
        customDir: restoreCustom ? restoreCustomDir : '',
      };
    });
    return {
      selections,
      custom: restoreCustom,
      customDir: restoreCustom ? restoreCustomDir : '',
      includePrimary,
      includeData,
      safety,
      conflictMode,
      clipCustom,
      deleteAfterRestore,
    };
  }

  const selectedRootKey = Array.from(selectedRoots).sort().join('|');
  const versionKey = JSON.stringify(selectedRoots.size ? Array.from(selectedRoots).map((root) => [root, selectedVersionFor(root)]) : []);
  const overridesKey = JSON.stringify(versionOverrides);
  const selectionKey = JSON.stringify(componentSelection);
  const customKey = restoreCustom ? restoreCustomDir : '';

  useEffect(() => {
    if (selectedRoots.size === 0) {
      setPlan(null);
      setPlanError('');
      setPlanLoading(false);
      return undefined;
    }
    let live = true;
    setPlanLoading(true);
    const timer = window.setTimeout(() => {
      const payload = buildPayload();
      const catalogSelections = (payload.selections || []).map((selection) => ({
        ...selection,
        components: null,
        includePrimary: true,
        includeData: true,
      }));
      const catalogPayload: HuskRestoreRequest = { ...payload, selections: catalogSelections, includePrimary: true, includeData: true };
      Promise.all([huskApi.planRestore(payload), huskApi.planRestore(catalogPayload)])
        .then(([previewPlan, catalogPlan]) => {
          if (!live) return;
          setPlan(previewPlan);
          setPlanError('');
          const nextCatalog: Record<string, HuskRestorePlanComponent[]> = {};
          for (const item of catalogPlan.items) nextCatalog[item.root] = item.components;
          setCatalog(nextCatalog);
          setVersionMap((current) => {
            const next = { ...current };
            for (const item of previewPlan.items) {
              if (item.versions?.length) next[item.root] = item.versions;
            }
            return next;
          });
        })
        .catch((error: unknown) => {
          if (!live) return;
          setPlan(null);
          setPlanError(error instanceof Error ? error.message : 'Could not build the restore plan.');
        })
        .finally(() => { if (live) setPlanLoading(false); });
    }, 140);
    return () => { live = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRootKey, versionKey, overridesKey, selectionKey, preset, restoreCustom, customKey, safety, conflictMode, clipCustom]);

  async function loadVersions(root: string) {
    try {
      const versions = await huskApi.listBackupVersions(root);
      if (versions.length) {
        setVersionMap((current) => ({ ...current, [root]: versions }));
        onVersionsChanged(root, versions);
      }
      return versions;
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Could not read backup versions.', 'error');
      return [];
    }
  }

  function toggleBackupSelection(root: string, checked: boolean) {
    setSelectedRoots((current) => {
      const next = new Set(current);
      if (checked) next.add(root); else next.delete(root);
      return next;
    });
    if (checked) {
      const backup = backups.find((entry) => entry.directory === root);
      if (backup) {
        setVersionByRoot((current) => ({ ...current, [root]: current[root] || backup.directory }));
        if (!versionMap[root]) {
          setVersionMap((current) => ({ ...current, [root]: backup.versions?.length ? backup.versions : [fallbackVersion(backup)] }));
        }
      }
      void loadVersions(root);
    }
  }

  function changeDefaultVersion(root: string, directory: string) {
    setVersionByRoot((current) => ({ ...current, [root]: directory }));
    setVersionOverrides((current) => {
      if (!current[root]) return current;
      const next = { ...current };
      delete next[root];
      return next;
    });
    setComponentSelection((current) => {
      if (!(root in current)) return current;
      const next = { ...current };
      delete next[root];
      return next;
    });
    setResult(null);
  }

  function changeComponentOverride(root: string, componentId: string, directory: string) {
    setVersionOverrides((current) => {
      const itemOverrides = { ...(current[root] || {}) };
      if (directory) itemOverrides[componentId] = directory;
      else delete itemOverrides[componentId];
      const next = { ...current };
      if (Object.keys(itemOverrides).length) next[root] = itemOverrides;
      else delete next[root];
      return next;
    });
  }

  function choosePreset(nextPreset: RestorePreset) {
    setPreset(nextPreset);
    setComponentSelection({});
  }

  function toggleComponent(root: string, componentId: string) {
    const components = catalog[root] || [];
    const explicit = componentSelection[root];
    const currentIds = components
      .filter((component) => (Array.isArray(explicit) ? explicit.includes(component.id) : componentSelected(root, component)))
      .map((component) => component.id);
    const next = currentIds.includes(componentId)
      ? currentIds.filter((id) => id !== componentId)
      : [...currentIds, componentId];
    setComponentSelection((current) => ({ ...current, [root]: next }));
    setPreset('custom');
  }

  async function togglePin(root: string, version: HuskBackupVersion) {
    try {
      await huskApi.setBackupVersionPin({ directory: version.directory, pinned: !version.pinned });
      await loadVersions(root);
      onMessage(version.pinned ? 'Version unpinned.' : 'Version pinned. It will be kept by retention.');
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Could not update this version.', 'error');
    }
  }

  async function removeVersion(root: string, version: HuskBackupVersion) {
    if (version.latest) return;
    const confirmed = await askConfirm({
      title: 'Delete saved version?',
      message: `Delete the saved version from ${formatWhen(version.date)}? This removes that copy from the backup drive and cannot be undone.`,
      confirmLabel: 'Delete version',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await huskApi.deleteBackupVersion({ itemRoot: root, versionDirectory: version.directory });
      await loadVersions(root);
      setVersionByRoot((current) => {
        if (current[root] !== version.directory) return current;
        const next = { ...current };
        delete next[root];
        return next;
      });
      setVersionOverrides((current) => {
        if (!current[root]) return current;
        const matching = Object.values(current[root]).some((directory) => directory === version.directory);
        if (!matching) return current;
        const itemOverrides: Record<string, string> = {};
        for (const [id, directory] of Object.entries(current[root])) {
          if (directory !== version.directory) itemOverrides[id] = directory;
        }
        const next = { ...current };
        if (Object.keys(itemOverrides).length) next[root] = itemOverrides; else delete next[root];
        return next;
      });
      onMessage(`Deleted the saved version from ${formatWhen(version.date)}.`);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Could not delete this version.', 'error');
    }
  }

  async function verifySelected() {
    const targets = backups.filter((backup) => selectedRoots.has(backup.directory));
    if (targets.length === 0) { onMessage('Select at least one backup to verify.', 'error'); return; }
    setVerifying(true);
    setVerification({});
    try {
      for (const [index, backup] of targets.entries()) {
        setVerifyProgress(`${deepVerify ? 'Deep checking' : 'Checking'} ${index + 1} of ${targets.length}: ${backup.name}`);
        const checked = await huskApi.verifyBackup(backup.directory, { deep: deepVerify });
        setVerification((current) => ({ ...current, [backup.directory]: checked }));
        onMessage(`${backup.name}: ${checked.summary}`);
      }
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Verification failed.', 'error');
    } finally {
      setVerifying(false);
      setVerifyProgress('');
    }
  }

  async function chooseRestoreFolder() {
    try {
      const folder = await huskApi.chooseFolder('Restore into this folder (for Steam: a Steam library folder). Emulator settings in AppData always go back to their original place.');
      if (folder) setRestoreCustomDir(folder);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Could not select the restore folder.', 'error');
    }
  }

  async function runRestore(payload: HuskRestoreRequest) {
    setRestoring(true);
    setResult(null);
    setRestoreLog([]);
    setRestoreStatus('Starting restore…');
    setRestoreProgress({ restoredBytes: 0, totalBytes: 0, restoredFiles: 0 });
    setLastPayload(payload);
    try {
      const restored = await huskApi.startRestore(payload);
      setResult(restored);
      const summary = restored.cancelled
        ? `Restore cancelled. ${plural(restored.ok, 'item')} completed.`
        : `Restored ${plural(restored.ok, 'item')}${restored.problems.length ? `, ${restored.problems.length} with problems: ${restored.problems.join(', ')}` : ''}.`;
      onMessage([summary, ...restoreNotes(restored.notes)].join(' '), restored.problems.length || restored.cancelled ? 'error' : 'info');
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Restore failed.', 'error');
    } finally {
      setRestoring(false);
      setRestoreStatus('');
    }
  }

  async function startRestore() {
    if (selectedRoots.size === 0) { onMessage('Select at least one backup to restore.', 'error'); return; }
    if (restoreCustom && !restoreCustomDir) { onMessage('Pick the folder to restore into, or choose "Put everything back where it was".', 'error'); return; }
    if (!plan || plan.totals.components === 0) { onMessage('Choose at least one component to restore.', 'error'); return; }
    if (plan.totals.blocked > 0) { onMessage('Resolve or deselect the blocked components before restoring.', 'error'); return; }
    if (confirmRestore) {
      const where = restoreCustom ? `into ${restoreCustomDir}` : 'to their original locations';
      const prompt = `Restore ${plural(plan.totals.components, 'component')} from ${plural(plan.totals.items, 'backup item')} ${where}?`
        + (plan.totals.conflicts ? ` ${plural(plan.totals.conflicts, 'existing target')} will be replaced or merged.` : '')
        + (safety ? ' Safety copies of replaced data will be made first.' : ' Safety copies are off.');
      const confirmed = await askConfirm({
        title: 'Start restore?',
        message: prompt,
        confirmLabel: 'Restore',
        danger: plan.totals.conflicts > 0,
      });
      if (!confirmed) return;
    }
    await runRestore(buildPayload());
  }

  async function retryFailed() {
    if (!result || !lastPayload || !result.items) return;
    const selections: HuskRestoreSelection[] = [];
    for (const item of result.items) {
      const failed = item.components.filter((component) => !component.ok);
      if (failed.length === 0) continue;
      const previous = (lastPayload.selections || []).find((selection) => selection.root === item.root);
      const overrides: Record<string, string> = {};
      for (const component of failed) {
        if (previous?.version && component.sourceVersionDirectory && component.sourceVersionDirectory !== previous.version) {
          overrides[component.id] = component.sourceVersionDirectory;
        }
      }
      selections.push({
        root: item.root,
        version: previous?.version || item.root,
        components: failed.map((component) => component.id),
        versionOverrides: overrides,
        includePrimary: true,
        includeData: true,
      });
    }
    if (selections.length === 0) return;
    const payload: HuskRestoreRequest = { ...lastPayload, selections };
    if (confirmRestore) {
      const count = selections.reduce((sum, selection) => sum + (selection.components?.length || 0), 0);
      const confirmed = await askConfirm({
        title: 'Retry failed components?',
        message: `Retry ${plural(count, 'failed component')}?`,
        confirmLabel: 'Retry',
      });
      if (!confirmed) return;
    }
    await runRestore(payload);
  }

  const hasClips = useMemo(() => {
    if (plan?.items.some((item) => item.kind === 'clips')) return true;
    return backups.some((backup) => selectedRoots.has(backup.directory) && (backup.kindKey === 'clips' || backup.kind === 'Clips'));
  }, [plan, backups, selectedRoots]);

  const previewItems = plan?.items || [];
  const percent = restoreProgress.totalBytes > 0 ? Math.min(100, (restoreProgress.restoredBytes / restoreProgress.totalBytes) * 100) : 0;
  const startDisabled = restoring || verifying || planLoading || selectedRoots.size === 0 || !plan || plan.totals.components === 0 || plan.totals.blocked > 0 || (restoreCustom && !restoreCustomDir);
  const olderVersionCount = selectedRoots.size === 0 ? 0 : Array.from(selectedRoots).reduce((count, root) => {
    const chosen = selectedVersionFor(root);
    const version = versionsFor(root).find((entry) => entry.directory === chosen);
    return count + (version && !version.latest ? 1 : 0);
  }, 0);
  const versionSummary = olderVersionCount === 0
    ? 'current version'
    : olderVersionCount === selectedRoots.size
      ? plural(olderVersionCount, 'older version')
      : `${plural(olderVersionCount, 'older version')} · others current`;

  function jumpToReview() {
    const node = reviewRef.current;
    if (!node) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    node.focus({ preventScroll: true });
  }

  return <div className="restore-view">
    <header className="page-header">
      <div>
        <div className="eyebrow">Put data back</div>
        <h1>Restore</h1>
        <p>Pick backup items, components, and versions, preview what will change, then restore.</p>
      </div>
    </header>

    {selectedRoots.size > 0 && <div className="restore-jump card">
      <div className="restore-jump-copy">
        <strong>{plural(selectedRoots.size, 'backup item')} selected</strong>
        <span aria-live="polite">
          {planLoading ? 'Calculating components…' : plan ? plural(plan.totals.components, 'component') : 'Components pending'} · {versionSummary}
          {plan && plan.totals.blocked > 0 ? ` · ${plural(plan.totals.blocked, 'blocked component')}` : ''}
        </span>
      </div>
      <button type="button" className="button secondary small" onClick={jumpToReview}>Jump to Review &amp; restore</button>
    </div>}

    <section className="restore-step card">
      <div className="step-head">
        <span className="step-number">1</span>
        <div>
          <h2>Choose backup items</h2>
          <p className="muted">Select one or more items. Older versions stay in the backup drive and can be chosen below.</p>
        </div>
        <div className="step-actions">
          <label className="inline-check" title="Hash files with SHA-256 when the backup contains hashes.">
            <input type="checkbox" checked={deepVerify} disabled={verifying || restoring} onChange={(event) => setDeepVerify(event.target.checked)} /> Deep verify (SHA-256)
          </label>
          <button type="button" className="button secondary" onClick={() => void onRescan()} disabled={backupsBusy || verifying || restoring}>{backupsBusy ? 'Scanning…' : 'Rescan'}</button>
          <button type="button" className="button secondary" onClick={() => void verifySelected()} disabled={verifying || restoring || selectedRoots.size === 0}>Verify selected{selectedRoots.size ? ` (${selectedRoots.size})` : ''}</button>
        </div>
      </div>
      {verifyProgress && <div className="scan-line" role="status"><span className="spinner" aria-hidden="true" />{verifyProgress}</div>}

      {!backupsLoaded && backups.length === 0 ? <div className="empty card">Looking for Husk and GameVault backups…</div>
        : backups.length === 0 ? <div className="empty card">No Husk or GameVault backups were found on the connected drives. Make a backup first, or connect the backup drive and rescan.</div>
          : <div className="backup-list">
            {backups.map((backup) => {
              const isSelected = selectedRoots.has(backup.directory);
              const checked = verification[backup.directory];
              const versions = versionsFor(backup.directory);
              const pinnedCount = versions.filter((version) => version.pinned).length;
              return <div key={backup.id} className={`backup-row ${isSelected ? 'selected' : ''}`}>
                <input type="checkbox" aria-label={`Select ${backup.name}`} checked={isSelected} disabled={verifying || restoring} onChange={(event) => toggleBackupSelection(backup.directory, event.target.checked)} />
                <div className="backup-main">
                  <div className="backup-title">
                    <strong>{backup.name}</strong>
                    <span className="tag">{backup.kind}</span>
                    {!backup.complete && <span className="tag warn">incomplete</span>}
                    {pinnedCount > 0 && <span className="tag pin">pinned</span>}
                    <span className="tag subtle">{versions.length || backup.versionCount || 1} version{(versions.length || backup.versionCount || 1) === 1 ? '' : 's'}</span>
                  </div>
                  <div className="backup-meta">
                    <span>{backup.provider || 'Unknown source'}</span>
                    <span>{backup.date || 'No backup date'}</span>
                    <span>{formatBytes(backup.size)}</span>
                    <span>{backup.contents || plural(backup.folderCount, 'folder')}</span>
                  </div>
                  <div className="backup-path" title={backup.directory}>{backup.directory}</div>
                  {checked && <div className={`backup-result ${checked.hasErrors ? 'bad' : 'good'}`}>
                    <span className="verify-label">{checked.deep ? 'Deep check (SHA-256)' : 'Quick check (sizes)'}</span> {checked.summary}
                  </div>}
                  {checked?.issues?.length ? <ul className="backup-issues">
                    {checked.issues.slice(0, 5).map((issue) => <li key={issue}>{issue}</li>)}
                    {checked.issues.length > 5 && <li>and {checked.issues.length - 5} more…</li>}
                  </ul> : null}
                </div>
              </div>;
            })}
          </div>}
    </section>

    {selectedRoots.size > 0 && <section className="restore-step card">
      <div className="step-head">
        <span className="step-number">2</span>
        <div>
          <h2>Components &amp; versions</h2>
          <p className="muted">Choose a default version for each item, or pick a different version for an individual component. Pin a version to protect it from retention pruning.</p>
        </div>
      </div>
      <div className="preset-row" role="group" aria-label="Restore preset">
        {presetInfo.map((option) => <button
          key={option.id}
          type="button"
          className={`preset-button ${preset === option.id ? 'on' : ''}`}
          aria-pressed={preset === option.id}
          title={option.hint}
          disabled={restoring}
          onClick={() => choosePreset(option.id)}
        >
          <strong>{option.label}</strong>
          <span>{option.hint}</span>
        </button>)}
      </div>

      {Array.from(selectedRoots).map((root) => {
        const backup = backups.find((entry) => entry.directory === root);
        if (!backup) return null;
        const versions = versionsFor(root);
        const selectedVersion = selectedVersionFor(root);
        const components = catalog[root] || [];
        return <div key={root} className="restore-item">
          <div className="restore-item-head">
            <div><strong>{backup.name}</strong><span className="muted">{backup.kind} · {backup.provider || 'Unknown source'}</span></div>
            <span className="muted">{components.filter((component) => componentSelected(root, component)).length} of {plural(components.length, 'component')} selected</span>
          </div>

          <div className="version-timeline" aria-label={`Versions of ${backup.name}`}>
            {versions.map((version) => {
              const isDefault = version.directory === selectedVersion;
              return <div key={version.directory} className={`version-chip ${isDefault ? 'selected' : ''}`}>
                <button type="button" className="version-main" onClick={() => changeDefaultVersion(root, version.directory)} disabled={restoring} aria-pressed={isDefault}>
                  <span className="version-date">{formatWhen(version.date)}</span>
                  <span className="version-meta">{formatBytes(version.size)} · {shortId(version.id)}</span>
                  <span className="version-tags">
                    {version.latest && <span className="tag">current</span>}
                    {!version.latest && <span className="tag subtle">older</span>}
                    {version.pinned && <span className="tag pin">pinned</span>}
                    {!version.complete && <span className="tag warn">incomplete</span>}
                  </span>
                </button>
                <div className="version-actions">
                  <button type="button" className="chip-action" disabled={restoring} onClick={() => void togglePin(root, version)}>{version.pinned ? 'Unpin' : 'Pin'}</button>
                  {!version.latest && <button type="button" className="chip-action danger" disabled={restoring} onClick={() => void removeVersion(root, version)}>Delete</button>}
                </div>
              </div>;
            })}
          </div>

          <div className="component-list">
            {components.length === 0 && <p className="muted">Reading backup contents…</p>}
            {components.map((component) => {
              const checked = componentSelected(root, component);
              const override = versionOverrides[root]?.[component.id] || '';
              const defaultVersionInfo = versions.find((version) => version.directory === selectedVersion);
              return <div key={component.id} className={`component-row ${checked ? 'selected' : ''}`}>
                <label className="component-check">
                  <input type="checkbox" checked={checked} disabled={restoring} onChange={() => toggleComponent(root, component.id)} />
                  <span>
                    <strong>{component.label}</strong>
                    <small>{component.category === 'primary' ? 'Game files / program / ROMs' : 'Saves, settings, firmware, clips'}{component.bytes ? ` · ${formatBytes(component.bytes)}` : ''}</small>
                  </span>
                </label>
                <select
                  className="sel component-version"
                  aria-label={`${component.label} version`}
                  value={override}
                  disabled={restoring}
                  onChange={(event) => changeComponentOverride(root, component.id, event.target.value)}
                >
                  <option value="">Same version as item ({defaultVersionInfo ? formatWhen(defaultVersionInfo.date) : 'current'})</option>
                  {versions.map((version) => <option key={version.directory} value={version.directory}>
                    {formatWhen(version.date)}{version.latest ? ' (current)' : ''}{version.pinned ? ' · pinned' : ''}
                  </option>)}
                </select>
              </div>;
            })}
          </div>
        </div>;
      })}
    </section>}

    <section className="restore-step card">
      <div className="step-head">
        <span className="step-number">3</span>
        <div>
          <h2>Restore setup</h2>
          <p className="muted">Choose where files go and how existing files are handled.</p>
        </div>
      </div>
      <div className="setup-grid">
        <div className="setup-block">
          <h3>Destination</h3>
          <div className="restore-targets">
            <label><input type="radio" name="restore-target" checked={!restoreCustom} disabled={restoring} onChange={() => setRestoreCustom(false)} /> Put everything back where it was</label>
            <label><input type="radio" name="restore-target" checked={restoreCustom} disabled={restoring} onChange={() => setRestoreCustom(true)} /> Restore into another folder</label>
          </div>
          {restoreCustom && <div className="restore-folder">
            <button type="button" className="button secondary" onClick={() => void chooseRestoreFolder()} disabled={restoring}>Choose folder</button>
            <span title={restoreCustomDir}>{restoreCustomDir || 'No folder selected yet'}</span>
            <small>Steam games go into this library&apos;s steamapps folder; emulator settings in AppData always return to their original place.</small>
          </div>}
          {restoreCustom && hasClips && <label className="inline-check clip-custom">
            <input type="checkbox" checked={clipCustom} disabled={restoring} onChange={(event) => setClipCustom(event.target.checked)} />
            Also put clip folders in this folder (otherwise clips return to their original folder)
          </label>}
        </div>

        <div className="setup-block">
          <h3>Existing files</h3>
          <div className="restore-targets vertical">
            <label><input type="radio" name="restore-conflict" checked={conflictMode === 'merge'} disabled={restoring} onChange={() => setConflictMode('merge')} /> Merge: overwrite matching files, keep other files already there</label>
            <label><input type="radio" name="restore-conflict" checked={conflictMode === 'replace'} disabled={restoring} onChange={() => setConflictMode('replace')} /> Replace: clear the target folder first, then copy the backup</label>
          </div>
          <label className="inline-check">
            <input type="checkbox" checked={safety} disabled={restoring} onChange={(event) => setSafety(event.target.checked)} />
            Keep safety copies of data that will be replaced
          </label>
          <label className="inline-check">
            <input type="checkbox" checked={deleteAfterRestore} disabled={restoring} onChange={(event) => setDeleteAfterRestore(event.target.checked)} />
            After a successful restore, remove the restored older backup versions (pinned versions and the current version are kept)
          </label>
          <p className="muted small-note">Restoring never deletes backup versions unless this option is checked. Cleanup happens only after the whole restore completes.</p>
        </div>
      </div>
    </section>

    <section ref={reviewRef} tabIndex={-1} className="restore-step card review-step" aria-label="Review and restore">
      <div className="step-head">
        <span className="step-number">4</span>
        <div>
          <h2>Review &amp; restore</h2>
          <p className="muted">Check the targets, conflicts, and safety copies before anything is written.</p>
        </div>
        <div className="step-actions">
          <button type="button" className="button primary" onClick={() => void startRestore()} disabled={startDisabled}>{restoring ? 'Restoring…' : plan?.totals.components ? `Restore ${plural(plan.totals.components, 'component')}` : 'Restore'}</button>
        </div>
      </div>

      {planLoading && <div className="scan-line" role="status"><span className="spinner" aria-hidden="true" />Building restore plan…</div>}
      {planError && <div className="notice warn"><strong>Could not build the restore plan</strong><span>{planError}</span></div>}
      {!planLoading && !planError && plan && <>
        <div className="plan-stats">
          <div><span>Items</span><strong>{plan.totals.items}</strong></div>
          <div><span>Components</span><strong>{plan.totals.components}</strong></div>
          <div><span>Data size</span><strong>{formatBytes(plan.totals.bytes)}</strong></div>
          <div><span>Existing targets</span><strong>{plan.totals.conflicts}</strong></div>
          <div><span>Blocked</span><strong className={plan.totals.blocked ? 'bad' : ''}>{plan.totals.blocked}</strong></div>
          <div><span>Safety copies</span><strong>{plan.totals.safetyCopies}</strong></div>
        </div>
        {plan.totals.blocked > 0 && <div className="notice warn"><strong>Some components are blocked</strong><span>Deselect a blocked component or choose another version to continue. Blocked components are listed below.</span></div>}
        {plan.safetyRoot && safety && <p className="muted small-note">Replaced data will be copied to <span className="path-inline" title={plan.safetyRoot}>{plan.safetyRoot}</span> before restoring.</p>}
        {plan.warnings.length > 0 && <ul className="plan-warnings">
          {plan.warnings.map((warning) => <li key={warning}>{warning.startsWith('steamlib:') ? `Steam library target: ${warning.slice(9)}` : warning}</li>)}
        </ul>}
        <div className="plan-items">
          {previewItems.map((item) => <div key={item.root} className="plan-item">
            <div className="plan-item-head">
              <strong>{item.name}</strong>
              <span className="muted">{item.kindName} · default version {formatWhen(item.primaryVersion.date)}{item.primaryVersion.latest ? ' (current)' : ''}</span>
            </div>
            {item.components.length === 0 && <p className="muted">No components selected for restore.</p>}
            {item.components.map((component) => <div key={component.id} className={`plan-component ${component.blocked ? 'blocked' : ''}`}>
              <div className="plan-component-head">
                <strong>{component.label}</strong>
                <div className="plan-tags">
                  <span className="tag subtle">version {shortId(component.sourceVersionId)} · {formatWhen(component.sourceVersionDate)}</span>
                  {component.overwrite && <span className="tag warn">replaces existing</span>}
                  {component.safety && <span className="tag good">safety copy</span>}
                  {component.blocked && <span className="tag danger">blocked</span>}
                </div>
              </div>
              {component.blocked && <p className="plan-error">{component.blockedReason || 'This component cannot be restored.'}</p>}
              <ul className="plan-targets">
                {component.targets.map((target) => <li key={`${target.target}-${target.sourceRelative}`}>
                  <span className="target-kind">{target.targetKind}</span>
                  <span className="path-inline" title={target.target}>{target.target}</span>
                  <span className="target-meta">{target.overwrite ? 'exists — will be overwritten' : target.exists ? 'target exists' : 'new'}{target.bytes ? ` · ${formatBytes(target.bytes)}` : ''}</span>
                </li>)}
              </ul>
            </div>)}
          </div>)}
        </div>
      </>}

      {restoring && <div className="progress-panel card">
        <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><i style={{ width: `${percent}%` }} /></div>
        <div className="progress-copy"><strong>{restorePaused ? 'Paused' : (restoreStatus || 'Working…')}</strong><span>{formatBytes(restoreProgress.restoredBytes)} of {formatBytes(restoreProgress.totalBytes)} · {restoreProgress.restoredFiles} files</span></div>
        <div className="actions">
          <button type="button" className="button secondary" onClick={() => { void huskApi.pauseRestore(!restorePaused); }}>{restorePaused ? 'Resume' : 'Pause'}</button>
          <button type="button" className="button secondary" onClick={() => { void huskApi.cancelRestore(); }}>Cancel</button>
        </div>
      </div>}
      {restoreLog.length > 0 && <pre className="backup-log" aria-label="Restore log">{restoreLog.slice(-14).join('\n')}</pre>}
    </section>

    {result && <section className="restore-step card restore-result">
      <div className="step-head">
        <span className={`step-number ${result.problems.length || result.cancelled ? 'warn' : 'good'}`}>{result.problems.length || result.cancelled ? '!' : '✓'}</span>
        <div>
          <h2>{result.cancelled ? 'Restore cancelled' : result.problems.length ? 'Restore finished with problems' : 'Restore complete'}</h2>
          <p className="muted">
            {result.totals ? `${result.totals.restoredComponents} of ${plural(result.totals.components, 'component')} restored across ${plural(result.totals.items, 'item')}.` : `${plural(result.ok, 'item')} restored.`}
            {result.restoredBytes ? ` ${formatBytes(result.restoredBytes)} copied.` : ''}
          </p>
        </div>
        {!!result.totals?.failedComponents && <div className="step-actions">
          <button type="button" className="button secondary" onClick={() => void retryFailed()} disabled={restoring}>Retry failed components</button>
        </div>}
      </div>
      {result.problems.length > 0 && <div className="notice warn"><strong>Problems</strong><span>{result.problems.join(', ')}</span></div>}
      {restoreNotes(result.notes).map((note) => <p key={note} className="muted small-note">{note}</p>)}
      {result.safetyRoot && <p className="muted small-note">Safety copies: <span className="path-inline" title={result.safetyRoot}>{result.safetyRoot}</span></p>}
      {result.deletedVersions && result.deletedVersions.length > 0 && <p className="muted small-note">Removed {plural(result.deletedVersions.length, 'restored older backup version')}.</p>}
      {result.cleanupProblems && result.cleanupProblems.length > 0 && <div className="notice warn"><strong>Cleanup problems</strong><span>{result.cleanupProblems.join(' ')}</span></div>}
      {result.items && result.items.length > 0 && <div className="result-items">
        {result.items.map((item) => <div key={item.root} className="result-item">
          <div className="result-item-head">
            <strong>{item.name}</strong>
            <span className={`tag ${item.ok ? 'good' : 'warn'}`}>{item.ok ? 'restored' : item.cancelled ? 'cancelled' : 'needs attention'}</span>
          </div>
          {item.components.map((component) => <div key={component.id} className={`result-component ${component.ok ? 'ok' : 'failed'}`}>
            <div className="result-component-head">
              <strong>{component.ok ? '✓' : '✕'} {component.label}</strong>
              <span className="muted">{component.ok ? `${component.files} files · ${formatBytes(component.bytes)}` : 'not restored'}</span>
            </div>
            {component.error && <p className="plan-error">{component.error}</p>}
            {component.targets.length > 0 && <ul className="plan-targets">
              {component.targets.map((target) => <li key={target}><span className="path-inline" title={target}>{target}</span></li>)}
            </ul>}
            {component.safetyPaths.length > 0 && <p className="muted small-note">Safety copy: <span className="path-inline" title={component.safetyPaths[0]}>{component.safetyPaths[0]}</span></p>}
          </div>)}
        </div>)}
      </div>}
    </section>}

    {confirmPrompt && <ConfirmDialog
      title={confirmPrompt.title}
      message={confirmPrompt.message}
      confirmLabel={confirmPrompt.confirmLabel}
      danger={confirmPrompt.danger}
      onConfirm={() => answerConfirm(true)}
      onCancel={() => answerConfirm(false)}
    />}
  </div>;
}
