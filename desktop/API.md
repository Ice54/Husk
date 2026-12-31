# Husk desktop API contract

This is the **only** boundary between the frontend and the backend.

- **Frontend-owned:** `desktop/src/` — React/Next.js UI, components, styles, `src/lib/husk-api.ts`, `src/types/husk.d.ts`.
- **Backend-owned:** `desktop/electron/` — Electron main process, preload bridge, Node services, filesystem/OS work.
- **Build/packaging:** `desktop/scripts/`, `desktop/installer/` are backend/build-side.

The renderer must never import Node, Electron, native modules, or backend files. It talks only to the typed `window.husk` object declared in `desktop/src/types/husk.d.ts`, wrapped by `desktop/src/lib/husk-api.ts`. A frontend replacement only needs `desktop/src/` and this document; if new backend capability is needed, add an item to `requests/FRONTEND_BACKEND.md` instead of reaching around the boundary.

All backend calls are `ipcRenderer.invoke` calls exposed through `contextBridge` in `desktop/electron/preload.cjs`. Main validates the sender with `assertMainWindow` and validates payload shapes before touching files or OS APIs. Rejected calls throw an `Error` whose message is safe to show; renderer code catches errors per workflow. None of this data is uploaded: everything is local to the PC and chosen backup destination, except explicit GitHub release lookups (metadata only).

## Methods

### App, settings, preferences

| Method | Request | Returns |
| --- | --- | --- |
| `getState()` | — | `{ name, version, platform, admin, settings }`. `settings` includes `preferences`, `retention`, and `schedule` with backward-compatible defaults. |
| `isAdmin()` | — | `boolean` (checks whether the process is elevated). |
| `restartAdmin()` | — | `{ ok: boolean, error: string }`. Waits for UAC/PowerShell. Only quits Husk when `ok` is true; cancellation/failure keeps the app open with `error`. |
| `updatePreferences(patch)` | `Partial<HuskPreferences>` | Full updated `HuskSettings`. Unknown/invalid fields are clamped to safe defaults. |
| `updateRetention(patch)` | `Partial<HuskRetention>` (`{ mode: 'count' \| 'all', keep?: number }`) | Full updated `HuskSettings`. `keep` is clamped to 1–100. The default is `{ mode: 'count', keep: 3 }`; users can raise it above 3, choose latest-only (`keep: 1`), or keep everything (`mode: 'all'`). |
| `saveGridKey(key)` | `string` | Updated `HuskSettings`. Stored locally; never sent anywhere except SteamGridDB requests when fetching art. |
| `clearArtCache()` | — | `{ removed: number }`. |
| `openDataFolder()` | — | `string` (empty on success; OS error text otherwise). Opens `%AppData%\Husk` (settings, logs, notifications, schedule state, FFmpeg). |
| `getLog()` | — | `{ lines: string[], path: string }` — tail of the local activity log. |
| `clearLog()` | — | `{ lines: string[], path: string }` after clearing. |
| `chooseFolder(title?)` | optional dialog title | `string \| null`. |
| `addLibraryFolder(kind, folder)` | kind: `games \| emulators \| roms \| clips` | Updated `settings.folders`. |
| `removeLibraryFolder(kind, folder)` | same | Updated `settings.folders`. |

`HuskPreferences`: `{ theme: 'dark' \| 'obsidian' \| 'alabaster', themeSource?: 'default' \| 'user' \| 'suite', startupPage: HuskPage \| 'remember', lastPage: HuskPage, backupIncludeGame: boolean, backupIncludeSaves: boolean, backupDeepVerify?: boolean, restoreSafety: boolean, confirmRestore: boolean, autoCheckUpdates: boolean }`.

Theme ids: `dark` (Husk Amber, default), `obsidian` (PowerTools Obsidian), and `alabaster` (PowerTools Alabaster). Choosing a theme in Settings sets `themeSource: 'user'`; existing saved choices always win. On first run, Husk reads the shared PowerTools all-tools installer file `%APPDATA%\PowerTools\suite-theme.json` (`husk-amber` → `dark`, `powertools-obsidian` → `obsidian`, `powertools-alabaster` → `alabaster`) and stores `themeSource: 'suite'`, following later suite-file updates until the user picks a theme in Husk.

`HuskRetention`: `{ mode: 'count' \| 'all', keep: number }`. Retention is applied per backup item only after a successful (`good`) backup: the new copy becomes the current latest version in the legacy-compatible item folder, the previous latest is archived under `.husk-history/<versionId>`, and older unpinned versions beyond the configured limit are pruned. Pinned versions, the current version, and the last remaining version are never deleted. Restoring does not prune versions unless the request sets `deleteAfterRestore: true`.

### Destination, drives, paths

| Method | Request | Returns |
| --- | --- | --- |
| `listDrives()` | — | `HuskDrive[]` (`root, label, format, type, ready, total, free`). |
| `chooseDestination()` | — | `string \| null` — folder picker for the backup destination. |
| `setDestination(value)` | path string | Saved destination string. |
| `measurePath(folder)` | path string | Byte size number. |
| `openPath(value)` | path string | `string` (empty on success, OS error text otherwise). |
| `showPath(value)` | path string | `void` (reveals in Explorer). |

### Library, art, clips, FFmpeg

| Method | Request | Returns |
| --- | --- | --- |
| `scanLibrary(force?)` | force boolean | `HuskScanResult`: `{ games, emulators, roms, clips, notes, watchPaths, steamRoot, cached, scannedAt }`. Uses gzip scan cache when not forced; fresh scans notify about newly detected library items (except first scan). |
| `getArt(request)` | `HuskArtRequest` (`steam`, `search`, `libretro`, `icon`, `thumbnail`) | Data URL string or `null`. |
| `getClipFiles(folder)` | path string | `HuskClipFile[]`, and allowlists those paths for the local media scheme. |
| `prepareClipAudio(video, sidecars)` | paths | `{ ok, ffmpeg, trackCount, tracks: [{ url, label, kind, index }], error }`. Uses `husk-media://` allowlisted URLs. |
| `exportClip(payload)` | `HuskClipExportRequest` (`mode: 'trim' \| 'frame'`, start/end/position/precise/volumes) | `{ ok, cancelled, path, output }`. Ask-save dialog for trims; originals are untouched. |
| `deleteClip({ folder, file })` | paths | `{ ok, deleted }` — moves clip and `.json`/`.txt` sidecars to Recycle Bin; path constrained inside the selected folder. |
| `getFfmpegStatus()` | — | `{ found: boolean, path: string }`. |
| `downloadFfmpeg()` | — | `{ ok: boolean, path: string, error: string }`; emits `ffmpeg-progress` events. |

### Backup, restore, verification

| Method | Request | Returns |
| --- | --- | --- |
| `startBackup(payload)` | `HuskBackupRequest` (`games, emulators, roms, clips, includeGame, includeSaves, selectedSaves?, deepVerify?`) | `HuskBackupResult`: `{ vault, ok, problems, cancelled, copiedBytes, copiedFiles, skipped }`. Writes into a staging folder, promotes a new dated version, then prunes old unpinned versions only when the item backup succeeded. Emits progress/log events and creates an in-app notification on completion/cancel/problem/admin-needed. |
| `cancelBackup()` / `pauseBackup(value)` | boolean for pause | Boolean state. |
| `planRestore(payload)` | `HuskRestoreRequest` | `HuskRestorePlan`: dry-run `{ ok, safetyRoot, items, totals, warnings, options }` with per-component targets, conflicts, safety copies, blocked reasons, and version metadata. Nothing is written. |
| `startRestore(payload)` | `HuskRestoreRequest` (`selections?, directories?, custom, customDir?, includePrimary, includeData, safety, conflictMode?, clipCustom?, deleteAfterRestore?`) | `HuskRestoreResult`: `{ ok, problems, cancelled, notes, restoredBytes, restoredFiles, safetyRoot, items?, deletedVersions?, cleanupProblems?, totals? }`. Notifies on completion/cancel/problem/admin-needed. |
| `cancelRestore()` / `pauseRestore(value)` | boolean for pause | Boolean state. |
| `findBackups()` | — | `HuskBackup[]` (Husk and legacy GameVault folders/manifests, including `versions`/`versionCount`/`pinned` when available). Skips `.husk-history` and `.husk-work` when scanning. |
| `listBackupVersions(itemRoot)` | current item folder | `HuskBackupVersion[]` (`id, directory, date, backupDate, size, complete, pinned, latest, legacy, kind, name, provider`). |
| `setBackupVersionPin({ directory, pinned })` | version directory | `{ directory, pinned, versionId }`. Pinned versions survive retention pruning. |
| `deleteBackupVersion({ itemRoot, versionDirectory })` | current item folder + old version directory | `{ ok }`. Only `.husk-history` versions can be deleted directly; the current version is never removed this way. |
| `verifyBackup(directory, options?)` | backup folder; optional `{ deep?: boolean }` | `HuskVerifyResult` (`hasIndex, complete, hasErrors, checked, missing?, mismatched?, unsafe?, bytes?, deep?, hashed?, hashAvailable?, hashMismatched?, issues?, summary`); emits `verification-progress`. Deep verification checks SHA-256 hashes when the backup recorded them and falls back to inventory/size checks for legacy backups. |
| `getBackupDetail(directory)` | backup folder | `HuskBackupDetail` for restore/display. |

`HuskRestoreSelection`: `{ root, version, components?: string[] \| null, versionOverrides?: Record<componentId, versionDirectory>, includePrimary?, includeData?, customDir? }`. `components: null` uses the preset (`includePrimary`/`includeData`); an explicit array restores exactly those component IDs. `versionOverrides` selects a different version for individual components while the rest of the item uses `version`. Conflict modes are `merge` (overwrite matching files, keep other files) and `replace` (clear the target first). Safety copies are made for replaced/deleted targets, and a failed safety copy aborts that component. `deleteAfterRestore` defaults to off and only removes successfully restored older versions, skipping pinned versions.

### Window controls (frameless style B)

| Method | Returns |
| --- | --- |
| `minimizeWindow()` | `true` |
| `toggleMaximizeWindow()` | `{ maximized: boolean }` |
| `closeWindow()` | `true` |
| `getWindowState()` | `{ maximized: boolean }` |

The window is frameless (`frame: false`) with no native menu (`Menu.setApplicationMenu(null)`). The renderer provides the top-right overlay controls and drag area. Main pushes `window-state` events on maximize/unmaximize/full-screen changes.

### Notifications

| Method | Request | Returns |
| --- | --- | --- |
| `listNotifications()` | — | `HuskNotification[]`, newest first (`id, kind, title, message, action, actionLabel, meta, createdAt, read`). |
| `markNotificationRead(id)` | id string | Updated list. |
| `markAllNotificationsRead()` | — | Updated list. |
| `clearNotifications()` | — | Empty list. |

Notifications are persisted locally so scheduled/headless runs can record events for the next app open. `kind` is one of `job`, `library`, `admin`, `update`, `schedule`, `info`/other backend labels. `action` is a frontend-handled hint (`open-library`, `open-settings`, `open-restore`, `restart-admin`); `actionLabel` is display text. The backend also pushes a `notification` event for each new item while the app is open.

### Error reports (local only)

| Method | Request | Returns |
| --- | --- | --- |
| `previewErrorReport(payload?)` | optional `{ includeLogs?: boolean; includeScreenshot?: boolean }` (logs default true, screenshot default false) | `HuskErrorReport`: `{ report, issueBody, title, githubUrl, includeLogs, includeScreenshot, bundle: { filename, entries, logLines, logBytes } }`. Builds a concise structured GitHub issue body plus the metadata for a local diagnostics bundle: `report.md`, sanitized `husk.log` (opt-in, up to 1,000 lines / 256 KB), `diagnostics.json`, `settings-summary.json`, `README.txt`, and optional `screenshot.png`. Paths, usernames, library names, destinations, keys, and secret-like values are redacted before returning. Nothing is uploaded or sent. |
| `saveErrorReport(payload?)` | optional `{ includeLogs?: boolean; includeScreenshot?: boolean }` | `HuskSavedErrorReport`: `{ ok, path, directory, filename, entries, logLines, logBytes, issueBody, report }`. Writes a `husk-diagnostics-YYYYMMDD-HHMMSS.zip` bundle under `%AppData%\Husk\reports\` (adds `-2`, `-3`, … if needed). GitHub cannot attach files from a URL, so the user drags this zip into the issue. |
| `openErrorReportIssue({ title, body })` | issue title + structured issue body (no inline log dump) | `boolean`; opens a prefilled new-issue page for `Ice54/Husk` in the default browser. The dialog saves the diagnostics bundle before calling this. The user still reviews, attaches the zip, and submits the issue on GitHub. |

### Automatic backup schedule

| Method | Request | Returns |
| --- | --- | --- |
| `getScheduleInfo()` | — | `{ schedule, state, items, task }`. `items` are selectable per-item override targets (`{ kind, key, name, detail }`); `state` has `lastRun` per item key and `lastScheduleRun`; `task` is the last Windows Task Scheduler registration result. |
| `saveSchedule(schedule)` | `Partial<HuskSchedule>` | `{ schedule, state, task }`. Validates/clamps values, saves to `settings.json`, registers/removes the per-user Windows scheduled task when `runWhenClosed` is on, and resets the in-app timer. |
| `runScheduledBackupsNow()` | — | `{ ran, due, ok, problems, cancelled, message }`. Runs only items currently due, using the same fresh-latest-copy behavior as scheduled runs. |

`HuskSchedule`: `{ enabled, frequency: 'daily' \| 'weekly' \| 'biweekly' \| 'monthly' \| 'interval', intervalDays, dayOfWeek, dayOfMonth, time, runWhenClosed, createdAt, categories: Record<'games'\|'emulators'\|'roms'\|'clips', 'inherit'\|'off'\|frequency>, overrides: Record<itemKey, 'off'\|frequency> }`.

Scheduling rules:
- Frequencies: daily, weekly (day of week), biweekly, monthly (day of month, clamped to month length), or custom interval in days. All use the local time setting.
- Overrides resolve item override → category override → default frequency; `off` skips; `inherit` means use the parent choice.
- Automatic runs create a new dated version per item (latest copy stays legacy-compatible at the item root; older versions move to `.husk-history/<versionId>`), then apply retention after each successful item backup.
- `runWhenClosed: true` registers/updates a per-user Windows Task Scheduler task `Husk Scheduled Backup` (no admin required) running `Husk.exe --scheduled-backup` daily at the chosen time. If Husk is already open, single-instance handoff triggers the due check in the running app.
- If the destination is unavailable, no destination is set, or no items are due, the backend records/logs the outcome and leaves existing backups untouched.

### Updates

| Method | Request | Returns |
| --- | --- | --- |
| `checkForUpdates()` | — | `{ ok, currentVersion, latestVersion?, updateAvailable?, releaseUrl?, releaseName?, notes?, publishedAt?, error? }`. Queries the latest GitHub release metadata for `Ice54/Husk`; no download/install. |
| `openReleasePage(url?)` | optional GitHub Husk URL | `boolean`; opens the release/project page in the default browser. Non-Husk URLs fall back to the releases page. |

On launch, if `preferences.autoCheckUpdates` is true, main silently checks after startup and adds a deduplicated `update` notification when a newer version exists.

## Pushed events (`onEvent`)

`onEvent(callback)` returns an unsubscribe function. Each message is `{ event: string, ...fields }`:

- `log`: `{ line }` — new activity log line.
- `scan-progress`: `{ stage, done? }`.
- `verification-progress`: `{ directory, checked, missing, mismatched, ... }`.
- `backup-progress`: `{ copiedBytes, copiedFiles, totalBytes, skipped, status?, paused? }`.
- `backup-log`: `{ message }`.
- `restore-progress`: same shape as backup progress for restores.
- `restore-log`: `{ message }`.
- `job-state`: `{ job: 'backup' \| 'restore', running, paused }`.
- `library-changed`: library folders changed on disk.
- `ffmpeg-progress`: `{ received, total }`.
- `window-state`: `{ maximized }`.
- `notification`: `{ notification: HuskNotification }` — a new persisted notification.

## Persisted local data (`%AppData%\Husk`, migrated from `%AppData%\GameVault` when present)

- `settings.json` — destination, last backup info, Grid key, custom scan folders, `preferences`, `retention`, `schedule` (backward-compatible defaults added on load).
- `schedule-state.json` — scheduler state (`lastRun`, `lastScheduleRun`).
- `notifications.json` — persisted notification entries and read flags (capped at 100).
- `seen-library.json` — previous library item keys used to detect new games/emulators/ROMs/clips.
- `scan-cache.json.gz` — gzip scan cache.
- `husk.log` — activity log.
- `reports\` — sanitized `husk-diagnostics-*.zip` bundles saved by the user from the problem-report dialog (opt-in; never uploaded automatically; attach manually on GitHub).
- FFmpeg and clip audio cache under the Husk app data directory.

Backups themselves remain plain folders on the chosen destination using the legacy `Husk\PC Games|Emulators|ROMs|Clips\...` layout and manifests; legacy GameVault backups are still readable. Each item's current version lives at the item root for legacy compatibility; older dated versions live under `.husk-history\<versionId>` beside it, and in-progress copies are staged under `.husk-work\<versionId>` until promoted.

## Guardrails

`desktop/tests/boundary.test.cjs` enforces:
1. No Node/Electron/native imports or backend globals in `desktop/src/`.
2. Every preload method is declared in `husk.d.ts`, every declared method is exposed by preload, and every method used by `husk-api.ts` is declared/exposed.
3. Every `husk:*` channel invoked by preload has an `ipcMain.handle` in `desktop/electron/main.cjs`.
4. The app keeps the custom frameless window and removes the default Electron menu.
