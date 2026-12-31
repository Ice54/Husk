'use client';

import { useEffect, useRef, useState } from 'react';
import { ErrorReportDialog } from '@/components/error-report-dialog';
import { huskApi } from '@/lib/husk-api';
import { handleTabListKeyDown } from '@/lib/use-tabs';

export type SettingsTab = 'preferences' | 'retention' | 'schedule' | 'library' | 'system' | 'about';

const tabs: Array<{ id: SettingsTab; label: string }> = [
  { id: 'preferences', label: 'Preferences' },
  { id: 'retention', label: 'Versions & retention' },
  { id: 'schedule', label: 'Backup schedule' },
  { id: 'library', label: 'Library & art' },
  { id: 'system', label: 'System' },
  { id: 'about', label: 'About' },
];
const tabIds: readonly SettingsTab[] = tabs.map((item) => item.id);
type InlinePrefSection = 'appearance' | 'startup' | 'defaults';
type InlineStatus = { state: 'saving' | 'saved' | 'error'; message: string };

const pageOptions: Array<{ value: HuskPage | 'remember'; label: string }> = [
  { value: 'remember', label: 'Remember last page' },
  { value: 'home', label: 'Home' },
  { value: 'library', label: 'Library' },
  { value: 'backups', label: 'Backups' },
  { value: 'activity', label: 'Activity' },
  { value: 'settings', label: 'Settings' },
];

const frequencyLabels: Record<HuskScheduleFrequency, string> = {
  daily: 'Every day',
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  monthly: 'Every month',
  interval: 'Custom interval (days)',
};

const choiceOptions: Array<{ value: HuskScheduleChoice; label: string }> = [
  { value: 'inherit', label: 'Use default' },
  { value: 'off', label: 'Do not back up automatically' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'interval', label: 'Custom interval' },
];

const kinds: Array<{ kind: HuskLibraryFolderKind; label: string }> = [
  { kind: 'games', label: 'Game folders' },
  { kind: 'emulators', label: 'Emulator folders' },
  { kind: 'roms', label: 'ROM folders' },
  { kind: 'clips', label: 'Clip folders' },
];

const categoryLabels: Array<{ kind: HuskLibraryFolderKind; label: string }> = [
  { kind: 'games', label: 'PC Games' },
  { kind: 'emulators', label: 'Emulators' },
  { kind: 'roms', label: 'ROMs' },
  { kind: 'clips', label: 'Clips' },
];

const weekDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function formatWhen(value: string) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function SettingsView({
  settings,
  admin,
  appVersion,
  appName,
  onSettingsChange,
  onSaveKey,
  onClearArt,
  onOpenData,
  onAddFolder,
  onRemoveFolder,
  onRestartAdmin,
  onOpenVersions,
  requestedTab,
}: {
  settings: HuskSettings | null;
  admin: boolean;
  appVersion: string;
  appName: string;
  onSettingsChange: (settings: HuskSettings) => void;
  onSaveKey: (key: string) => Promise<void> | void;
  onClearArt: () => Promise<void> | void;
  onOpenData: () => Promise<void> | void;
  onAddFolder: (kind: HuskLibraryFolderKind) => Promise<void> | void;
  onRemoveFolder: (kind: HuskLibraryFolderKind, folder: string) => Promise<void> | void;
  onRestartAdmin: () => Promise<{ ok: boolean; error: string }>;
  onOpenVersions?: () => void;
  requestedTab?: SettingsTab | null;
}) {
  const [tab, setTab] = useState<SettingsTab>('preferences');
  const [key, setKey] = useState(settings?.gridKey || '');
  const [status, setStatus] = useState('');
  const [inlineStatus, setInlineStatus] = useState<Partial<Record<InlinePrefSection, InlineStatus>>>({});
  const inlineTimers = useRef<Partial<Record<InlinePrefSection, number | null>>>({});
  const [busyPref, setBusyPref] = useState(false);
  const [retentionMode, setRetentionMode] = useState<'count' | 'all'>(settings?.retention.mode || 'count');
  const [retentionKeep, setRetentionKeep] = useState(settings?.retention.keep || 3);
  const [retentionStatus, setRetentionStatus] = useState('');
  const [savingRetention, setSavingRetention] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const [scheduleInfo, setScheduleInfo] = useState<HuskScheduleInfo | null>(null);
  const [scheduleDraft, setScheduleDraft] = useState<HuskSchedule | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [runningSchedule, setRunningSchedule] = useState(false);
  const [scheduleMessage, setScheduleMessage] = useState('');

  const [ffmpeg, setFfmpeg] = useState<{ found: boolean; path: string } | null>(null);
  const [ffmpegBusy, setFfmpegBusy] = useState(false);
  const [ffmpegProgress, setFfmpegProgress] = useState('');
  const [ffmpegMessage, setFfmpegMessage] = useState('');

  const [updateResult, setUpdateResult] = useState<HuskUpdateResult | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');

  useEffect(() => { setKey(settings?.gridKey || ''); }, [settings?.gridKey]);
  useEffect(() => () => {
    for (const timer of Object.values(inlineTimers.current)) {
      if (typeof timer === 'number') window.clearTimeout(timer);
    }
    inlineTimers.current = {};
  }, []);

  useEffect(() => {
    if (!settings?.retention) return;
    setRetentionMode(settings.retention.mode);
    setRetentionKeep(settings.retention.keep);
  }, [settings?.retention.mode, settings?.retention.keep]);

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
      setStatus('');
    }
  }, [requestedTab]);

  useEffect(() => {
    if (tab !== 'system') return;
    huskApi.getFfmpegStatus().then(setFfmpeg).catch(() => setFfmpeg({ found: false, path: '' }));
  }, [tab]);

  useEffect(() => {
    if (tab !== 'schedule') return;
    let live = true;
    setLoadingSchedule(true);
    huskApi.getScheduleInfo()
      .then((info) => {
        if (!live) return;
        setScheduleInfo(info);
        setScheduleDraft(info.schedule);
      })
      .catch((error: unknown) => { if (live) setScheduleMessage(error instanceof Error ? error.message : 'Could not load the schedule.'); })
      .finally(() => { if (live) setLoadingSchedule(false); });
    return () => { live = false; };
  }, [tab]);

  useEffect(() => {
    if (tab !== 'system') return;
    return huskApi.onEvent((message) => {
      if (message.event !== 'ffmpeg-progress') return;
      const received = Number(message.received || 0);
      const total = Number(message.total || 0);
      setFfmpegProgress(total > 0
        ? `${(received / 1024 / 1024).toFixed(1)} MB of ${(total / 1024 / 1024).toFixed(1)} MB (${Math.round((received / total) * 100)}%)`
        : `${(received / 1024 / 1024).toFixed(1)} MB downloaded`);
    });
  }, [tab]);

  const prefs = settings?.preferences;

  async function saveRetention() {
    setSavingRetention(true);
    setRetentionStatus('');
    try {
      const updated = await huskApi.updateRetention({
        mode: retentionMode,
        keep: Math.min(100, Math.max(1, Math.round(Number(retentionKeep) || 3))),
      });
      onSettingsChange(updated);
      setRetentionMode(updated.retention.mode);
      setRetentionKeep(updated.retention.keep);
      setRetentionStatus(updated.retention.mode === 'all'
        ? 'Saved. Husk will keep all versions; this applies after the next successful backup.'
        : updated.retention.keep === 1
          ? 'Saved. Husk will keep only the latest version per item after the next successful backup.'
          : `Saved. Husk will keep the latest ${updated.retention.keep} versions per item after the next successful backup.`);
    } catch (error) {
      setRetentionStatus(error instanceof Error ? error.message : 'Could not save retention settings.');
    } finally {
      setSavingRetention(false);
    }
  }

  function quickRetention(mode: 'count' | 'all', keep?: number) {
    setRetentionMode(mode);
    if (mode === 'count' && keep) setRetentionKeep(keep);
    setRetentionStatus('');
  }

  async function updatePrefs(patch: Partial<HuskPreferences>, message = 'Preferences saved.', section?: InlinePrefSection) {
    setBusyPref(true);
    if (section) {
      setInlineStatus((current) => ({ ...current, [section]: { state: 'saving', message: 'Saving…' } }));
    } else {
      setStatus('');
    }
    try {
      const updated = await huskApi.updatePreferences(patch);
      onSettingsChange(updated);
      if (section) {
        setInlineStatus((current) => ({ ...current, [section]: { state: 'saved', message: 'Saved' } }));
        const previous = inlineTimers.current[section];
        if (typeof previous === 'number') window.clearTimeout(previous);
        inlineTimers.current[section] = window.setTimeout(() => {
          setInlineStatus((current) => {
            if (current[section]?.state !== 'saved') return current;
            const next = { ...current };
            delete next[section];
            return next;
          });
          inlineTimers.current[section] = null;
        }, 3200);
      } else {
        setStatus(message);
      }
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Could not save preferences.';
      if (section) setInlineStatus((current) => ({ ...current, [section]: { state: 'error', message: text } }));
      else setStatus(text);
    } finally {
      setBusyPref(false);
    }
  }

  function inlineStatusView(section: InlinePrefSection) {
    const value = inlineStatus[section];
    return <span className={`settings-inline-status ${value?.state === 'error' ? 'error' : ''}`} role="status" aria-live="polite">{value?.message || ''}</span>;
  }

  function selectTab(next: SettingsTab) {
    setTab(next);
    setStatus('');
  }

  function patchSchedule(patch: Partial<HuskSchedule>) {
    setScheduleDraft((current) => current ? { ...current, ...patch } : current);
  }

  function patchCategory(kind: HuskLibraryFolderKind, value: HuskScheduleChoice) {
    setScheduleDraft((current) => current ? { ...current, categories: { ...current.categories, [kind]: value } } : current);
  }

  function patchOverride(itemKey: string, value: HuskScheduleChoice) {
    setScheduleDraft((current) => {
      if (!current) return current;
      const overrides = { ...current.overrides };
      if (value === 'inherit') delete overrides[itemKey]; else overrides[itemKey] = value;
      return { ...current, overrides };
    });
  }

  async function saveSchedule() {
    if (!scheduleDraft) return;
    setSavingSchedule(true);
    setScheduleMessage('');
    try {
      const result = await huskApi.saveSchedule(scheduleDraft);
      setScheduleDraft(result.schedule);
      setScheduleInfo((current) => current ? { ...current, schedule: result.schedule, state: result.state, task: result.task } : current);
      if (settings) onSettingsChange({ ...settings, schedule: result.schedule });
      setScheduleMessage(result.task && !result.task.ok
        ? `Schedule saved, but the Windows task could not be registered: ${result.task.error}`
        : result.schedule.enabled
          ? (result.schedule.runWhenClosed ? 'Schedule saved. Automatic backups will also run while Husk is closed.' : 'Schedule saved. Automatic backups run while Husk is open.')
          : 'Automatic backups are turned off.');
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : 'Could not save the schedule.');
    } finally {
      setSavingSchedule(false);
    }
  }

  async function runScheduleNow() {
    setRunningSchedule(true);
    setScheduleMessage('');
    try {
      const result = await huskApi.runScheduledBackupsNow();
      setScheduleMessage(result.ran ? result.message : (result.message || 'Nothing was due.'));
      const info = await huskApi.getScheduleInfo();
      setScheduleInfo(info);
      if (settings) onSettingsChange({ ...settings, schedule: info.schedule });
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : 'Could not run the automatic backup check.');
    } finally {
      setRunningSchedule(false);
    }
  }

  async function downloadFfmpeg() {
    setFfmpegBusy(true);
    setFfmpegMessage('');
    setFfmpegProgress('');
    try {
      const result = await huskApi.downloadFfmpeg();
      setFfmpegMessage(result.ok ? 'FFmpeg is ready.' : (result.error || 'FFmpeg download failed.'));
      const status = await huskApi.getFfmpegStatus();
      setFfmpeg(status);
    } catch (error) {
      setFfmpegMessage(error instanceof Error ? error.message : 'FFmpeg download failed.');
    } finally {
      setFfmpegBusy(false);
      setFfmpegProgress('');
    }
  }

  async function checkUpdates() {
    setCheckingUpdates(true);
    try {
      const result = await huskApi.checkForUpdates();
      setUpdateResult(result);
    } catch (error) {
      setUpdateResult({ ok: false, currentVersion: appVersion, error: error instanceof Error ? error.message : 'Update check failed.' });
    } finally {
      setCheckingUpdates(false);
    }
  }

  async function restartAdmin() {
    setAdminBusy(true);
    setAdminError('');
    try {
      const result = await onRestartAdmin();
      if (!result.ok) setAdminError(result.error || 'Administrator permission was not granted.');
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : 'Could not restart as administrator.');
    } finally {
      setAdminBusy(false);
    }
  }

  return <div className="settings-view">
    <div className="tabs settings-tabs" role="tablist" aria-label="Settings sections">
      {tabs.map((item) => <button
        key={item.id}
        type="button"
        role="tab"
        id={`settings-tab-${item.id}`}
        data-tab-id={item.id}
        aria-selected={tab === item.id}
        aria-controls={`settings-panel-${item.id}`}
        tabIndex={tab === item.id ? 0 : -1}
        className={`tab ${tab === item.id ? 'on' : ''}`}
        onClick={() => selectTab(item.id)}
        onKeyDown={(event) => handleTabListKeyDown(tabIds, tab, selectTab, event)}
      >{item.label}</button>)}
    </div>

    <div role="tabpanel" id="settings-panel-preferences" aria-labelledby="settings-tab-preferences" tabIndex={0} hidden={tab !== 'preferences'}>
    {tab === 'preferences' && <div className="settings-stack">
      <div className="card settings-card">
        <div className="section-head"><div><h2>Appearance</h2><p className="muted">Choose a palette. PowerTools suite themes match Folio and Cull, and the all-tools installer can pre-select one on first run.</p></div>{inlineStatusView('appearance')}</div>
        <div className="setting-row">
          <div>
            <strong>Theme</strong>
            <span className="muted">{prefs?.themeSource === 'suite' ? 'Set by the PowerTools installer. Choosing a theme here overrides it.' : 'Choose how Husk looks.'}</span>
          </div>
          <select className="sel" value={prefs?.theme || 'dark'} onChange={(event) => void updatePrefs({ theme: event.target.value as HuskPreferences['theme'] }, 'Preferences saved.', 'appearance')} disabled={busyPref}>
            <option value="dark">Husk Amber (default)</option>
            <option value="obsidian">PowerTools Obsidian (dark)</option>
            <option value="alabaster">PowerTools Alabaster (light)</option>
          </select>
        </div>
      </div>

      <div className="card settings-card">
        <div className="section-head"><div><h2>Startup &amp; behavior</h2><p className="muted">Control what opens first and which confirmations appear.</p></div>{inlineStatusView('startup')}</div>
        <div className="setting-row">
          <div><strong>Startup page</strong><span className="muted">Page shown when Husk opens.</span></div>
          <select className="sel" value={prefs?.startupPage || 'home'} onChange={(event) => void updatePrefs({ startupPage: event.target.value as HuskPreferences['startupPage'] }, 'Preferences saved.', 'startup')} disabled={busyPref}>
            {pageOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <label className="setting-row check-setting">
          <input type="checkbox" checked={prefs?.confirmRestore !== false} onChange={(event) => void updatePrefs({ confirmRestore: event.target.checked }, 'Preferences saved.', 'startup')} disabled={busyPref} />
          <span><strong>Ask before restoring</strong><small className="muted">Show a confirmation before replacing files on the Restore page.</small></span>
        </label>
        <label className="setting-row check-setting">
          <input type="checkbox" checked={prefs?.autoCheckUpdates !== false} onChange={(event) => void updatePrefs({ autoCheckUpdates: event.target.checked }, 'Preferences saved.', 'startup')} disabled={busyPref} />
          <span><strong>Check for updates on launch</strong><small className="muted">Looks up the latest GitHub release and notifies you if a newer version exists.</small></span>
        </label>
      </div>

      <div className="card settings-card">
        <div className="section-head"><div><h2>Backup &amp; restore defaults</h2><p className="muted">Initial choices when you open the Backup and Restore pages.</p></div>{inlineStatusView('defaults')}</div>
        <label className="setting-row check-setting">
          <input type="checkbox" checked={prefs?.backupIncludeGame !== false} onChange={(event) => void updatePrefs({ backupIncludeGame: event.target.checked }, 'Preferences saved.', 'defaults')} disabled={busyPref} />
          <span><strong>Include game files by default</strong><small className="muted">Pre-tick game files in manual backups.</small></span>
        </label>
        <label className="setting-row check-setting">
          <input type="checkbox" checked={prefs?.backupIncludeSaves !== false} onChange={(event) => void updatePrefs({ backupIncludeSaves: event.target.checked }, 'Preferences saved.', 'defaults')} disabled={busyPref} />
          <span><strong>Include save folders by default</strong><small className="muted">Pre-tick save data and emulator settings.</small></span>
        </label>
        <label className="setting-row check-setting">
          <input type="checkbox" checked={prefs?.restoreSafety !== false} onChange={(event) => void updatePrefs({ restoreSafety: event.target.checked }, 'Preferences saved.', 'defaults')} disabled={busyPref} />
          <span><strong>Keep safety copies by default</strong><small className="muted">Copy replaced data to Documents\Husk Restore Safety before restoring.</small></span>
        </label>
        <label className="setting-row check-setting">
          <input type="checkbox" checked={prefs?.backupDeepVerify === true} onChange={(event) => void updatePrefs({ backupDeepVerify: event.target.checked }, 'Preferences saved.', 'defaults')} disabled={busyPref} />
          <span><strong>Deep verify new backups (SHA-256)</strong><small className="muted">Hash copied files so Verify can detect silent corruption. Slower; older backups without hashes fall back to size checks.</small></span>
        </label>
      </div>
      {status && <div className="settings-status" role="status" aria-live="polite">{status}</div>}
    </div>}
    </div>

    <div role="tabpanel" id="settings-panel-retention" aria-labelledby="settings-tab-retention" tabIndex={0} hidden={tab !== 'retention'}>
    {tab === 'retention' && <div className="settings-stack">
      <div className="card settings-card">
        <div className="section-head">
          <div>
            <h2>Backup versions &amp; retention</h2>
            <p className="muted">Husk keeps the latest copy of each item in its usual folder and stores older dated versions in a hidden <code>.husk-history</code> folder beside it. Choose how many versions to keep per item. The default is the latest 3, and you can raise it as high as you like. Changes are saved with <strong>Save retention</strong> and apply after the next successful backup.</p>
          </div>
        </div>
        <div className="retention-current card inner-card">
          <span className="muted">Current setting</span>
          <strong>{settings?.retention.mode === 'all' ? 'Keep all versions' : settings?.retention.keep === 1 ? 'Keep only the latest version per item' : `Keep the latest ${settings?.retention.keep ?? 3} versions per item`}</strong>
        </div>
        <div className="retention-modes">
          <label className={`retention-option ${retentionMode === 'count' ? 'on' : ''}`}>
            <input type="radio" name="retention-mode" checked={retentionMode === 'count'} onChange={() => quickRetention('count')} />
            <span>
              <strong>Keep a limited number of versions</strong>
              <small className="muted">Keep the newest N versions per item. Older unpinned versions are removed only after a successful backup. The latest version is never deleted.</small>
            </span>
          </label>
          {retentionMode === 'count' && <div className="retention-count-row">
            <span className="muted">Versions to keep</span>
            <button type="button" className="button secondary small" aria-label="Keep one fewer version" title="Keep one fewer version" onClick={() => setRetentionKeep((value) => Math.max(1, value - 1))} disabled={retentionKeep <= 1}>−</button>
            <input
              className="text-input narrow retention-number"
              type="number"
              min={1}
              max={100}
              aria-label="Versions to keep per item"
              value={retentionKeep}
              onChange={(event) => setRetentionKeep(Math.min(100, Math.max(1, Math.round(Number(event.target.value) || 1))))}
            />
            <button type="button" className="button secondary small" aria-label="Keep one more version" title="Keep one more version" onClick={() => setRetentionKeep((value) => Math.min(100, value + 1))} disabled={retentionKeep >= 100}>+</button>
            <div className="quick-chips">
              {[1, 3, 5, 10, 25, 50].map((value) => <button
                key={value}
                type="button"
                className={`quick-chip ${retentionKeep === value ? 'on' : ''}`}
                onClick={() => setRetentionKeep(value)}
              >{value === 1 ? 'Latest only' : `${value} versions`}</button>)}
            </div>
            <small className="muted">Enter any number from 1 to 100, so you can keep more than 3 whenever you want.</small>
          </div>}
          <label className={`retention-option ${retentionMode === 'all' ? 'on' : ''}`}>
            <input type="radio" name="retention-mode" checked={retentionMode === 'all'} onChange={() => quickRetention('all')} />
            <span>
              <strong>Keep all versions</strong>
              <small className="muted">Never prune automatically. You can still pin or delete individual old versions yourself.</small>
            </span>
          </label>
        </div>
        <div className="schedule-actions">
          <button type="button" className="button primary" onClick={() => void saveRetention()} disabled={savingRetention}>{savingRetention ? 'Saving…' : 'Save retention'}</button>
          {onOpenVersions && <button type="button" className="button secondary" onClick={onOpenVersions}>Pin or delete versions in Backups</button>}
        </div>
        {retentionStatus && <div className="settings-status">{retentionStatus}</div>}
        <div className="meta-list">
          <div className="meta-row"><span>When pruning runs</span><code>Only after a successful backup</code></div>
          <div className="meta-row"><span>Protected versions</span><code>Pinned versions and the current version are never deleted</code></div>
          <div className="meta-row"><span>Changing this setting</span><code>Saved with Save retention; applies after the next successful backup, existing versions stay until then</code></div>
          <div className="meta-row"><span>Where older versions live</span><code>Item folder \ .husk-history \ &lt;version&gt;</code></div>
        </div>
      </div>
    </div>}
    </div>

    <div role="tabpanel" id="settings-panel-schedule" aria-labelledby="settings-tab-schedule" tabIndex={0} hidden={tab !== 'schedule'}>
    {tab === 'schedule' && <div className="settings-stack">
      <div className="card settings-card">
        <div className="section-head"><div><h2>Automatic backups</h2><p className="muted">Scheduled backups create a dated version just like manual backups. Retention runs after each successful backup. Schedule changes are saved with <strong>Save schedule</strong>.</p></div></div>
        {loadingSchedule && !scheduleDraft ? <p className="muted">Loading schedule…</p> : !scheduleDraft ? <p className="muted">Schedule not available yet.</p> : <>
          <label className="setting-row check-setting">
            <input type="checkbox" checked={scheduleDraft.enabled} onChange={(event) => patchSchedule({ enabled: event.target.checked })} />
            <span><strong>Run automatic backups</strong><small className="muted">Uses your default frequency below unless a type or item overrides it.</small></span>
          </label>
          <div className="setting-row">
            <div><strong>Default frequency</strong><span className="muted">Applies to every library type that uses the default.</span></div>
            <select className="sel" value={scheduleDraft.frequency} onChange={(event) => patchSchedule({ frequency: event.target.value as HuskScheduleFrequency })}>
              {(Object.keys(frequencyLabels) as HuskScheduleFrequency[]).map((value) => <option key={value} value={value}>{frequencyLabels[value]}</option>)}
            </select>
          </div>
          {scheduleDraft.frequency === 'weekly' && <div className="setting-row">
            <div><strong>Day of week</strong><span className="muted">Weekly backups run on this day.</span></div>
            <select className="sel" value={scheduleDraft.dayOfWeek} onChange={(event) => patchSchedule({ dayOfWeek: Number(event.target.value) })}>
              {weekDays.map((day, index) => <option key={day} value={index}>{day}</option>)}
            </select>
          </div>}
          {scheduleDraft.frequency === 'monthly' && <div className="setting-row">
            <div><strong>Day of month</strong><span className="muted">Clamped to the last day in shorter months.</span></div>
            <input className="text-input narrow" type="number" min={1} max={31} value={scheduleDraft.dayOfMonth} onChange={(event) => patchSchedule({ dayOfMonth: Math.min(31, Math.max(1, Number(event.target.value) || 1)) })} />
          </div>}
          {scheduleDraft.frequency === 'interval' && <div className="setting-row">
            <div><strong>Every N days</strong><span className="muted">1 to 365 days between automatic backups.</span></div>
            <input className="text-input narrow" type="number" min={1} max={365} value={scheduleDraft.intervalDays} onChange={(event) => patchSchedule({ intervalDays: Math.min(365, Math.max(1, Number(event.target.value) || 1)) })} />
          </div>}
          <div className="setting-row">
            <div><strong>Time of day</strong><span className="muted">Local time for the scheduled check.</span></div>
            <input className="text-input narrow" type="time" value={scheduleDraft.time || '02:00'} onChange={(event) => patchSchedule({ time: event.target.value || '02:00' })} />
          </div>
          <label className="setting-row check-setting">
            <input type="checkbox" checked={scheduleDraft.runWhenClosed} onChange={(event) => patchSchedule({ runWhenClosed: event.target.checked })} />
            <span><strong>Run automatic backups even when Husk is closed</strong><small className="muted">Registers a per-user Windows Task Scheduler task (no administrator rights needed). Husk checks for due items in the background and records notifications for the next time you open it.</small></span>
          </label>
        </>}
      </div>

      {scheduleDraft && <div className="card settings-card">
        <div className="section-head"><div><h2>Per-type overrides</h2><p className="muted">Set a different frequency for PC games, emulators, ROMs, or clips.</p></div></div>
        {categoryLabels.map(({ kind, label }) => <div key={kind} className="setting-row">
          <div><strong>{label}</strong></div>
          <select className="sel" value={scheduleDraft.categories[kind] || 'inherit'} onChange={(event) => patchCategory(kind, event.target.value as HuskScheduleChoice)}>
            {choiceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>)}
      </div>}

      {scheduleDraft && <div className="card settings-card">
        <div className="section-head"><div><h2>Per-item overrides</h2><p className="muted">Override frequency for a specific game, app folder, emulator, ROM system, or clip folder. Items use the type/default schedule unless set here.</p></div></div>
        {scheduleInfo && scheduleInfo.items.length === 0 ? <p className="muted">No library items found yet. Scan the Library first to choose individual overrides.</p> : <div className="override-list">
          {(scheduleInfo?.items || []).map((item) => <div key={item.key} className="setting-row compact">
            <div><strong>{item.name}</strong><span className="muted">{item.kind} · {item.detail || item.key}</span></div>
            <select className="sel" value={scheduleDraft.overrides[item.key] || 'inherit'} onChange={(event) => patchOverride(item.key, event.target.value as HuskScheduleChoice)}>
              {choiceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>)}
        </div>}
      </div>}

      {scheduleDraft && <div className="card settings-card">
        <div className="schedule-actions">
          <button type="button" className="button primary" onClick={() => void saveSchedule()} disabled={savingSchedule}>{savingSchedule ? 'Saving…' : 'Save schedule'}</button>
          <button type="button" className="button secondary" onClick={() => void runScheduleNow()} disabled={runningSchedule}>{runningSchedule ? 'Checking…' : 'Check & run due backups now'}</button>
        </div>
        <div className="meta-list">
          <div className="meta-row"><span>Last automatic run</span><code>{formatWhen(scheduleInfo?.state?.lastScheduleRun || '')}</code></div>
          <div className="meta-row"><span>Windows task (when closed)</span><code>{scheduleDraft.runWhenClosed ? (scheduleInfo?.task?.ok === false ? `Problem: ${scheduleInfo.task.error}` : 'Will be registered when saved') : 'Not used'}</code></div>
          <div className="meta-row"><span>Behavior</span><code>Creates a new dated version per item, then applies version retention</code></div>
        </div>
        {scheduleMessage && <div className="settings-status">{scheduleMessage}</div>}
      </div>}
    </div>}
    </div>

    <div role="tabpanel" id="settings-panel-library" aria-labelledby="settings-tab-library" tabIndex={0} hidden={tab !== 'library'}>
    {tab === 'library' && <div className="settings-stack">
      <div className="card settings-card">
        <div className="section-head"><div><h2>Cover art</h2><p className="muted">SteamGridDB key is optional. Without it Husk uses Steam and libretro art where available. The key is stored locally in your Husk settings.</p></div></div>
        <div className="field-row"><input className="text-input" value={key} onChange={(e) => setKey(e.target.value)} placeholder="SteamGridDB API key (optional)" /><button className="button" onClick={() => void onSaveKey(key)}>Save key</button><button className="button secondary" onClick={() => void onClearArt()}>Clear cached art</button></div>
        <p className="muted" style={{ marginTop: 10 }}>Current: {settings?.gridKey ? 'Key saved locally.' : 'No key saved.'}</p>
      </div>
      <div className="card settings-card">
        <div className="section-head"><div><h2>Library folders</h2><p className="muted">Add folders Husk should scan. Removing a folder only removes it from scanning.</p></div><button className="button secondary" onClick={() => void onOpenData()}>Open Husk data folder</button></div>
        <div className="folder-groups">{kinds.map(({ kind, label }) => {
          const items = settings?.folders?.[kind] || [];
          return <div key={kind} className="folder-group"><div className="folder-group-head"><strong>{label}</strong><button className="button secondary small" onClick={() => void onAddFolder(kind)}>Add folder</button></div>
            {items.length === 0 ? <p className="muted">No extra folders.</p> : <div className="folder-list">{items.map((folder) => <div key={folder} className="folder-row"><span title={folder}>{folder}</span><button className="button secondary small" onClick={() => void onRemoveFolder(kind, folder)}>Remove</button></div>)}</div>}
          </div>;
        })}</div>
      </div>
    </div>}
    </div>

    <div role="tabpanel" id="settings-panel-system" aria-labelledby="settings-tab-system" tabIndex={0} hidden={tab !== 'system'}>
    {tab === 'system' && <div className="settings-stack">
      <div className="card settings-card">
        <div className="section-head"><div><h2>FFmpeg</h2><p className="muted">Used for clip trimming, frame export, and multi-track audio. Husk downloads it locally into your app data; clips and videos never leave your PC.</p></div></div>
        <div className="setting-row">
          <div><strong>{ffmpeg ? (ffmpeg.found ? 'FFmpeg is ready' : 'FFmpeg is not installed') : 'Checking FFmpeg…'}</strong><span className="muted">{ffmpeg?.path || 'Not found yet'}</span></div>
          <button type="button" className="button primary" onClick={() => void downloadFfmpeg()} disabled={ffmpegBusy}>{ffmpegBusy ? 'Downloading…' : ffmpeg?.found ? 'Download / update FFmpeg' : 'Download FFmpeg'}</button>
        </div>
        {ffmpegProgress && <p className="muted">{ffmpegProgress}</p>}
        {ffmpegMessage && <div className="settings-status">{ffmpegMessage}</div>}
      </div>

      <div className="card settings-card">
        <div className="section-head"><div><h2>Updates</h2><p className="muted">Husk checks the latest GitHub release. Nothing is downloaded or installed automatically.</p></div></div>
        <div className="setting-row">
          <div><strong>Current version</strong><span className="muted">{appName} {appVersion}</span></div>
          <button type="button" className="button secondary" onClick={() => void checkUpdates()} disabled={checkingUpdates}>{checkingUpdates ? 'Checking…' : 'Check for updates'}</button>
        </div>
        {updateResult && <div className={`update-result ${updateResult.ok ? (updateResult.updateAvailable ? 'warn' : 'good') : 'bad'}`}>
          {updateResult.ok
            ? updateResult.updateAvailable
              ? <><strong>Version {updateResult.latestVersion} is available</strong><span>{updateResult.releaseName}</span>{updateResult.notes && <p>{updateResult.notes}</p>}<button type="button" className="button secondary small" onClick={() => void huskApi.openReleasePage(updateResult.releaseUrl)}>Open release page</button></>
              : <><strong>You are up to date</strong><span>Husk {updateResult.currentVersion} is the latest release.</span></>
            : <><strong>Update check failed</strong><span>{updateResult.error || 'Could not reach GitHub.'}</span></>}
        </div>}
      </div>

      <div className="card settings-card">
        <div className="section-head"><div><h2>Administrator</h2><p className="muted">Normal scanning, backups, and restores to your own folders and drives work without administrator rights. Windows only requires elevation when Husk writes into protected locations such as Program Files, ProgramData (for example Epic manifests), or game/save folders with restrictive permissions.</p></div></div>
        <div className="setting-row">
          <div><strong>{admin ? 'Running as administrator' : 'Running as a standard user'}</strong><span className="muted">{admin ? 'Protected locations can be restored directly.' : 'Husk will prompt you to restart as administrator if an operation needs it.'}</span></div>
          {!admin && <button type="button" className="button secondary" onClick={() => void restartAdmin()} disabled={adminBusy}>{adminBusy ? 'Waiting for permission…' : 'Restart as administrator'}</button>}
        </div>
        {adminError && <div className="settings-status error">{adminError}</div>}
      </div>

      <div className="card settings-card">
        <div className="section-head"><div><h2>Data &amp; logs</h2><p className="muted">Husk stores settings, logs, notifications, and schedules locally in your Windows user data folder.</p></div></div>
        <div className="folder-row"><span>Destination: {settings?.destination || 'Not set'}</span></div>
        <div className="schedule-actions">
          <button type="button" className="button secondary" onClick={() => void onOpenData()}>Open Husk data &amp; log folder</button>
        </div>
      </div>

      <div className="card settings-card">
        <div className="section-head"><div><h2>Problem report</h2><p className="muted">Build a concise GitHub issue and a local sanitized diagnostics zip (report, environment details, safe settings summary, optional sanitized log and screenshot). Paths, usernames, destinations, keys, and secrets are redacted. Nothing is uploaded automatically; save the zip under AppData\Husk\reports, open a prefilled GitHub issue, and drag the zip into the issue.</p></div></div>
        <div className="schedule-actions">
          <button type="button" className="button secondary" onClick={() => setReportOpen(true)}>Preview problem report…</button>
        </div>
      </div>
    </div>}
    </div>

    <div role="tabpanel" id="settings-panel-about" aria-labelledby="settings-tab-about" tabIndex={0} hidden={tab !== 'about'}>
    {tab === 'about' && <div className="settings-stack">
      <div className="card settings-card about-card">
        <div className="about-mark">H</div>
        <h2>{appName}</h2>
        <p className="muted">Version {appVersion}</p>
        <p>Husk keeps your PC games, emulators, ROMs, clips, saves, and settings backed up locally. Files are copied in plain folders and never uploaded.</p>
        <div className="schedule-actions">
          <button type="button" className="button secondary" onClick={() => void huskApi.openReleasePage('https://github.com/Ice54/Husk')}>Open project on GitHub</button>
        </div>
        <div className="meta-list">
          <div className="meta-row"><span>License</span><code>MIT</code></div>
          <div className="meta-row"><span>Desktop stack</span><code>Electron + Next.js UI, local Node services</code></div>
          <div className="meta-row"><span>Data location</span><code>Local Windows app data only</code></div>
          <div className="meta-row"><span>Backup format</span><code>Legacy GameVault/Husk folder layout and manifests</code></div>
        </div>
      </div>
    </div>}
    </div>
    {reportOpen && <ErrorReportDialog
      onClose={() => setReportOpen(false)}
      onMessage={(message, kind) => {
        if (kind === 'error') setStatus(message);
      }}
    />}
  </div>;
}
