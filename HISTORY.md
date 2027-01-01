# Husk — complete history and timeline

This is the long-form record of how Husk got from a small C# WinForms app called GameVault to the Windows Electron/Next.js desktop app that exists today. It pulls together the owner's requests (`requests/REQUEST_LOG.md`), the agents' work log (`requests/WORK_LOG.md`), the changelog (`CHANGELOG.md`), and the git history into one readable narrative.

- **Current state:** desktop-only (Electron + Next.js/React + local Node services), version `0.3.0`, with R-024 PowerTools suite parity completed on 2026-12-31 (selectable Husk themes + suite-installer theme seeding, branded exe/installer icons + metadata, signing hooks, shared suite theme contract used by the all-tools installer; verification in `W-023`), following R-023 low-visual-impact UX/mouse/accessibility/renderer-performance polish completed on 2026-12-30 (renderer-only, dark UI/layout unchanged; packaged verification in `W-022`), R-022 professional GitHub repository cleanup + public `v0.3.0` release on 2026-12-28 (commit `c43c891`; README/CONTRIBUTING/SECURITY/templates/screenshots/brand assets, repo metadata, CI/release workflow polish, and release assets), R-021 in-app Restore confirmation dialogs + stale-log cleanup (`ecf0214`, 2026-12-28), R-020 clip viewer chrome hiding + overflow-proof sizing (`3c669c6`, 2026-12-25), R-019 Clips viewer redesign + right-side edit dock (`47eadea`, 2026-12-24), and R-017 diagnostics bundle / R-018 smoke-hygiene follow-up, 2026-12-17.
- **Legacy C# app status:** removed from the working tree in `5c79973`; the last complete C# version is in git history at `6b5b325`.
- **History sources:** `git log`, `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`, `CHANGELOG.md` (all kept; this file is a synthesis, not a replacement).

---

## At a glance

| Area | Today |
| --- | --- |
| App shell | Electron main process + static-exported Next.js App Router UI (React 19) |
| Backend | Local Node services in `desktop/electron/services/`, exposed over typed `window.husk` preload IPC |
| Renderer boundary | No Node/Electron imports; context isolation on, `nodeIntegration` off, `sandbox` on |
| Data scope | PC games and saves, emulators, ROMs, and clips (scanners, art, backup, restore, verify) |
| Backup format | Legacy `Husk\PC Games|Emulators|ROMs|Clips` layout, `manifest.json`, `_about.txt`, `_integrity.jsonl.gz`; newest version at item root, older versions under `.husk-history\<versionId>`, staging under `.husk-work\<versionId>` |
| Retention | Default latest 3 versions per item; user-configurable 1–100, latest-only, or keep-all; pinned versions protected; pruning only after successful backup |
| Restore | Staged workflow with presets, per-component selection, per-component version overrides, dry-run plan preview, merge/replace conflicts, safety copies incl. clips, opt-in delete-after-restore, structured results |
| Legacy compatibility | Reads legacy `GameVault` backup folders/manifests and `%AppData%\GameVault` settings; manifests with UTF-8 BOM tolerated |
| Packaging | `npm run dist:portable` and `npm run dist:installer` → `desktop/release/Husk-Setup.exe` + `desktop/release/portable` |
| CI/release | `.github/workflows/build.yml` and `release.yml` build/test/package only the desktop target; `v*` tags publish installer + portable zip |
| Tests | `npm test` — 96 passing, plus `npm run typecheck` and `npm run build` |
| Local data | Caches/logs/diagnostics zips in `%AppData%\Husk`; no telemetry; network only for optional cover art and consent-based FFmpeg download |

---

## Timeline

### 0. Origin: GameVault (before / around 2026-12-06)

- **Commit `109d5ed` — Initial commit (2026-12-06).**
  A C# WinForms application (`src/`) that backed up and restored Windows PC gaming data: games and saves across launchers, emulators, ROMs, and clips.
- **Rename and GitHub readiness (owner request R-001, work entry W-001).**
  The project was renamed **GameVault → Husk** (GameVault was already used by several GitHub projects; names like Packrat were considered before Husk was chosen). Added README, MIT `LICENSE`, `.gitignore`, issue/PR templates, `CONTRIBUTING.md`, `CHANGELOG.md`, CI build + release workflows, and GitHub metadata guidance.
- **Publishing (R-002).**
  The repo was pushed to `Ice54/Husk`; an initial GitHub placeholder commit was replaced with `--force-with-lease`.

### 1. C# app hardening and UI replacement (2026-12)

This phase turned the WinForms app into a WebView2-hosted HTML UI and made it usable day to day. Most of it happened before the multi-agent logs existed and was later backfilled into `WORK_LOG.md` as W-001…W-004.

- **New UI (R-003, W-002).**
  The old WinForms interface was replaced by an HTML/CSS/JS UI in a WebView2 window with Home, Library, Restore, Activity, and Settings pages, a details dialog, and a progress dock. Dark warm palette with an amber accent. The C# side became a thin JSON bridge: page sends `{ "cmd": ... }`, C# emits `{ "evt": ... }`. Covers were served from `https://husk.app/art/...`.
- **Windows installer (R-004, W-002).**
  Added `installer/Husk.iss` (Inno Setup, installed WebView2 Runtime when missing), `installer/build-installer.bat`, CI workflow updates, and a `build.bat` that downloaded the WebView2 libraries.
- **UI previews and walkthrough (R-005, W-002).**
  Screenshots of every page from mock data plus a written summary.
- **Responsiveness and theming fixes (R-006, W-003).**
  Drive reads, free-space checks, cover-art encoding, and backup pre-checks moved off the UI thread; page updates coalesced; a UI-stall watchdog logged to `husk.log`; WebView2 page auto-reload; dark title bar; in-page confirm/notice dialogs replaced Windows message boxes; clip player palette aligned.
- **Additional C#-era work recorded later (W-004, commit `a5abaf1`).**
  Startup scan cache (`backend/ScanCache.cs`), compressed integrity inventory and read-only verification (`backend/Integrity.cs`, Restore "Verify selected"), scan generations to ignore stale results, folder watchers, scan serialization, a clip-player rewrite (`backend/ClipBrowser.cs`), and the first Electron/Next.js experiment under `desktop/`.
  The repository was reshuffled into `backend/` (C#), `frontend/` (UI), and `desktop/` (the new port).
  **Commit `a5abaf1` — "Organize project and add backup verification" (2026-12-12):** the main organizational checkpoint for this phase.

### 2. Multi-agent coordination (2026-12-12)

- **R-007 / W-005:** owner established the working agreement — Claude is the main frontend developer, occasionally helps on the backend, and every owner request must be recorded in a shared request log.
- **R-008:** explained ways to run Claude within OpenCode, and the option of a shared work log.
- **R-009:** created the coordination files still used today:
  - `requests/REQUEST_LOG.md` — chronological owner requests `R-###`, never deleted; only Status/Result update.
  - `requests/WORK_LOG.md` — append-only agent work log `W-###` with file locks for in-progress work.
  - `AGENTS.md` — rules for OpenCode and other agents; default ownership (Claude → `desktop/src/`, OpenCode → `desktop/electron/`).
  - `requests/FRONTEND_BACKEND.md` — handoff queue (`FE-###`) when UI work needs backend capability.

### 3. Desktop target foundations (2026-12-12)

The Electron/Next.js app under `desktop/` grew from a preview into the future primary target.

- **Commit `70fd38b` — "Add Next.js/Electron desktop app with backup discovery and verification" (2026-12-12 14:19).**
  - Static-exported Next.js App Router + React renderer.
  - Electron main process with preload bridge (`window.husk`), narrow typed IPC (`desktop/src/types/husk.d.ts`).
  - Local Node services for settings (including `%AppData%\GameVault` migration/persistence), drive listing, destination selection, backup discovery, and read-only verification.
  - `desktop/scripts/dev.cjs`, `desktop/scripts/package-win.cjs`, base unit tests.
- **Commit `733dafe` — "Port game scanning and scan cache to the desktop app" (2026-12-12 14:25).**
  Game scanning (Steam, Epic, known folders, etc.), scan result caching, scan-cache tests.
- **Commit `259aa1e` — "Add registry game scans, save-folder matching, and scan cache versioning" (2026-12-12 14:29).**
  Registry-based scans for GOG/Ubisoft/EA, general save-folder matching under usual Windows save roots, and versioned scan cache entries.

### 4. Full desktop feature port (2026-12-13 – 2026-12-14)

Owner request **R-010** ("complete the react and nodejs transfer") drove the main porting work; **R-011** ("finish what is left…") covered the completion pass.

#### 4.1 Library, Clips, art, scanning, and multi-kind backup

- **Commit `a0c9490` — "Port full legacy Library, Clips page, art and multi-kind backup to desktop app" (2026-12-13 19:13; W-006).**
  - **Library parity:** Games / Emulators / ROMs cover grid with provider, console, and franchise grouping; search; select all shown / clear; rescan; add folder; 168px covers with legacy aspect and check overlay; badge/initial placeholders; detail modal with per-save/component checkboxes and "Add to backup".
  - **Clips moved out of Library tabs** into their own sidebar page: grouped clip cards, thumbnails, file-list modal, open/reveal, search, rescan, add folder.
  - **Scanners:** emulators (definitions and AppData/Documents data dirs ported from `backend/Emulators.cs`), ROMs (system/extension/hint tables, cue/zip/iso handling, saves, franchises), clips (NVIDIA ShadowPlay, Xbox Game Bar, manual roots, sidecar audio).
  - **Art service:** ports legacy HTTP lookup (Steam CDN + store search, SteamGridDB with `gridKey`, libretro boxart), adds Electron file icons/video thumbnails, cached under `%AppData%\Husk\art` with a 3-day negative cache.
  - **Backup writer:** writes legacy `Husk\PC Games|Emulators|ROMs|Clips` layout with `Emulators\<Emulator>\program|dataN`, `ROMs\<Console>\<Franchise>`, `Clips\<Game>\files`, manifests, `_about.txt`, `_catalog.txt`, and compressed `_integrity.jsonl.gz` inventories.
  - **Scan cache:** version 2 / scanner version 3 stores all four kinds.
  - Verified with 33 tests, typecheck, build, portable package, and a packaged-app CDP smoke against the real machine (60 games in 6 provider groups, 6 emulators, 26 clip folders, art as data URLs, modal/selection flows).

#### 4.2 Restore for all four kinds

- **Commit `13fdef4` — "Port restore for games, emulators, ROMs and clips to desktop app" (2026-12-13 19:35; W-007).**
  - Ported `RunRestore` / `RestoreGame` / `RestoreSaves` / `RestoreEmulator` / `RestoreRoms`.
  - Reads Husk and legacy GameVault manifests (UTF-8 BOM tolerated); original or custom destination.
  - Steam games → `<chosen>\steamapps\common\<folder>` with `appmanifest_*.acf`; Epic games rewrite the manifest in `%ProgramData%\Epic\EpicGamesLauncher\Data\Manifests`; other games → `<chosen>\<folder>`.
  - Emulator program folders may go to a custom folder while settings/saves/firmware return to their original paths.
  - ROMs restore to recorded original paths, or fall back to `Documents\Husk ROMs\<System>` when the original drive is missing; custom restores use `<chosen>\<System>\<Franchise>`.
  - Clips restore their `files` folder to the recorded original folder.
  - Safety copies of existing saves/settings can be written to `Documents\Husk Restore Safety\<timestamp>\...` first.
  - Manifest paths confined inside the backup folder; restoring into the backup itself refused.
  - Restore page gained original/custom target radios, folder picker, game/data and safety toggles, progress meter with Cancel, and launcher-specific result guidance.
  - Tests grew to 41; packaged-app smoke found a synthetic backup and restored it to its recorded original path; direct IPC restore to a custom folder succeeded.

#### 4.3 Clip playback, multi-track audio, per-track volume controls, export, FFmpeg

Owner request: "give liek volum bars for both audio tracks and make it an option".

- **Commit `261ba1b` — "Add desktop clip playback with multi-track audio controls" (2026-12-14 20:15; W-009).**
  - Added a privileged local `husk-media://local/<encoded-path>` protocol with byte-range support and an allowlist (only clip files returned by `husk:clips:files` are served). This fixed the packaged `MEDIA_ELEMENT_ERROR` playback failure.
  - Added `desktop/electron/services/media.cjs` and `desktop/electron/services/ffmpeg.cjs`.
  - FFmpeg probes/extracts embedded audio tracks into cached local M4A files and can mix tracks for trim export; FFmpeg download on demand from the official gyan.dev essentials build (same source as the old C# app), after consent.
  - Clip player UI: play/pause, seek, ±5s, frame step, playback speed, master volume/mute, mark IN/OUT, "Show in folder".
  - **Per-track volume controls option:** "Per-track audio levels" shows a volume slider per extracted track, synced with the video; turning it off falls back to the video's default audio.
  - Trim export (MP4 copy applying selected track volumes) and frame capture (PNG). Originals are never modified.
  - Verified 45 tests, typecheck, build, portable package, plus packaged-app CDP smoke with a real clip (range request 206, two-track clip with two synced audio elements and per-track sliders, frame save produced a PNG).

#### 4.4 Pause/resume/cancel, activity, settings, clip delete, watchers

- **Commit `4944948` — "Complete desktop port controls, settings, and activity" (2026-12-14 20:38; W-010 finishing W-008's slice).**
  - Shared job control (`desktop/electron/services/job-control.cjs`) wired into backup/restore services and IPC: **pause, resume, cancel**, with checkpoints in the copy loops.
  - **Activity page** backed by `%AppData%\Husk\logs\husk.log` (`app-log.cjs`) with refresh/clear/open; job start/progress/pause/cancel events recorded.
  - **Settings page:** save/clear SteamGridDB key, clear cached art, add/remove library folders for all four kinds, open Husk data folder.
  - **Clip delete:** move clip + sidecar `.json`/`.txt` files to the Recycle Bin from the player (confirmation required; blocked while a backup/restore is running; paths constrained to the selected clip folder).
- **Commit `6b5b325` — "Fix desktop main IPC syntax and polish clip/library UX" (2026-12-14 20:51).**
  - Closed the `registerIpc` block syntax fix in `desktop/electron/main.cjs`.
  - Clip delete switched to Recycle Bin (`shell.trashItem`) instead of permanent delete.
  - Watchers for scanned library folders notify the UI when folders change, so new installs/clips prompt for a rescan.
  - Small UI string/layout cleanups.
  - This is the last commit containing the C# app.

### 5. Desktop becomes the only build target (2026-12-14 – 2026-12-15)

Owner request **R-012**: "is it ported like can we delte the c++ build or whatever it was" → agreed plan to ship the installer + CI first, validate, then remove the C# app. Work logged as **W-011**.

- **Commit `5c79973` — "Make the desktop app the only build target" (2026-12-15 17:12).**
  - **Installer:** `desktop/installer/Husk.iss`, `desktop/scripts/dist-installer.cjs`, `npm run dist:installer` → `desktop/release/Husk-Setup.exe` + `desktop/release/portable`. Reuses the old C# installer AppId `{6F0B3A52-8C1D-4E77-A3B9-2D5E7C41F9A6}` so an existing install upgrades in place; removes the old WebView2 Runtime DLLs via `[InstallDelete]` (Electron bundles Chromium).
  - **CI/release switch:** `.github/workflows/build.yml` and `release.yml` run tests, typecheck, build, portable package, and installer on `windows-latest`; `v*` tags publish `Husk-Setup.exe` + `Husk-portable.zip`. All C# jobs removed.
  - **Restart as administrator:** new `desktop/electron/services/windows-admin.cjs` (elevation probe via `net session`, relaunch via PowerShell `Start-Process -Verb RunAs`), IPC `husk:app:isAdmin` / `husk:app:restartAdmin`, `admin` flag in app state, sidebar shows "Administrator" or a restart button.
  - **Real validation:**
    - End-to-end backup + restore of owner data: Epic game (`Crashlands`, ~130 MB), mGBA emulator (~107 MB), clip folder (`Content Warning`, ~5.2 MB), small GBA ROM, and a real 5,611,009,601-byte Switch ROM (`Super Mario Odyssey.nsp`) restored to a custom folder with identical size and zero problems.
    - Installer compiled with Inno Setup 7.1.1 and validated via a silent install to a temp folder: `Husk.exe`, Chromium/Electron files, and `resources/app` present; no WebView2 DLLs.
  - **Legacy C# app removed:** deleted `backend/` (14 files), `frontend/` (`index.html`, `ui.css`, `ui.js`), `build.bat`, and `installer/` — ~8,358 lines removed. Old code remains recoverable in git history at `6b5b325`.
  - Cleaned `.gitignore`; rewrote `README.md`, `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `desktop/README.md`, `CHANGELOG.md`; updated request/work logs; removed stale "use the current C# Husk build" UI text.
  - Verification: 52 tests (including 5 new `windows-admin.test.cjs` tests), typecheck, build, `node --check`, `dist:installer`, real large-ROM restore.

### 6. History consolidation (2026-12-15)

- **R-013 / W-012:** added this `HISTORY.md` timeline and linked it from the README and docs, so the story of what changed, what was needed, and what remains is in one place.

### 7. UX fix and preferences batch (2026-12-15)

- **R-014 / W-013:** fixed the reported desktop UX problems and added the requested features: `dist:installer` now builds a fresh Next.js export before packaging; real Activity and Settings views are wired in (removing stale C# migration copy, the “Desktop app” pill, the bottom “Local Node bridge connected…” status bar, the default File/Edit/View/Window menu, and the sidebar Administrator footer); frameless style-B window with integrated top-right minimize/maximize/close controls and draggable top edge; in-app notification center with toasts for backup/restore outcomes, new library items, admin-needed permission errors, updates, and scheduled runs; restart-as-administrator now waits for UAC/PowerShell and keeps Husk open on cancel/failure; Settings tabs for Preferences (Dark theme box, startup page, backup/restore defaults, confirmations, auto update check), Backup schedule (daily/weekly/biweekly/monthly/custom, per-type and per-item overrides, fresh latest copy per item, optional run-when-closed Windows Task Scheduler task), Library & art, System (FFmpeg, update check, admin explanation/restart, data & log folder), and in-app About. Also added `desktop/API.md` contract docs and boundary/contract tests so the frontend can be replaced independently of the backend.

### 8. UI/UX overhaul, versioned history/retention, version-aware restore, error reports (2026-12-15)

- **R-015 / W-014:** applied usability/UX principles across the app and added the requested backup-history and error-reporting features. UI now has 5 destinations (Home, Library with Games/Emulators/ROMs/Clips tabs, Backups with Back up/Restore tabs, Activity, Settings), a semantic token stylesheet for swappable themes (provisional refined dark palette, native Segoe UI Variable/Segoe UI), SVG icons, accessible dialogs (focus trap/Escape), responsive breakpoints, reduced-motion support, auto-dismissing transient status messages that clear on navigation, durable events in notifications/Activity, and an active backup/restore job indicator in the sidebar. Backup history: each successful backup stages in `.husk-work\<versionId>`, promotes the new copy to the legacy-compatible item root, archives the previous latest under `.husk-history\<versionId>`, then applies retention only on success. Default retention is latest 3; Settings → Versions & retention lets the user keep any count 1–100, latest-only, or keep all; versions can be pinned or deleted individually; the current version, pinned versions, and the last remaining version are never pruned. Optional deep SHA-256 verification records per-file hashes with legacy fallback. Restore is a staged workspace: backup/component/version selection, presets (Full, Saves & settings, Game files/primary, Custom), version timeline per item, per-component version overrides, original/custom targets, merge/replace conflict mode, safety copies (including clips), opt-in delete-after-restore (pinned versions skipped), dry-run plan preview with targets/conflicts/safety/blocked reasons, progress, and structured per-item/component results with retry. Restoring never deletes backup versions unless explicitly opted in. Error reports are built locally and sanitized (paths, usernames, secret-like values redacted), previewed in a dialog, and can be copied, saved under `%AppData%\Husk\reports\`, or used to open a prefilled GitHub issue at `Ice54/Husk`; nothing is uploaded automatically. New tests cover retention/pruning/pinning, restore planning/overrides/safety/cleanup, and error-report sanitization; `desktop/API.md` was updated for the new IPC.

### 9. Clip player polish and packaged verification of R-015 (2026-12-16–17)

- **R-016 / W-015:** polished the Library → Clips player/editor (accessible dialog with focus trap/Escape/focus restore, keyboard shortcuts including I/O marks and mute, custom trim-range timeline with IN/OUT markers, play-selection stop, richer metadata, per-track mix/reset, prev/next clip navigation, inline delete confirmation to Recycle Bin, last-export feedback with Show in folder / Open file, refreshed file list, details modal accessibility, SVG icons) and fixed backups reporting 0 B for Custom-folder games by recording manifest `gameSize` and save sizes from bytes actually copied. Verified the remaining R-015 items in the packaged app on a temp fixture: deep SHA-256 verify catches a single flipped byte that quick size verification passes; the sidebar active-job indicator appears during a real backup and clears after; real multi-version retention with keep=3 prunes the oldest after each successful backup, preserves pinned versions across backups, prunes them once unpinned, rejects deleting the current version, and persists Settings retention modes; the sanitized error-report dialog saves locally and its real Open GitHub issue button opens a prefilled `Ice54/Husk` issue tab in the default browser. Temp fixtures were cleaned and the real settings file was untouched.

### 10. Diagnostics zip bundle and professional GitHub issue flow (2026-12-17)

- **R-017 / W-016:** replaced the old report/plain-text GitHub issue flow with a concise, structured issue template plus a local sanitized diagnostics archive. `zip.cjs` is a dependency-free ZIP writer (CRC32 + deflate/store, UTF-8 names, rejects unsafe paths). `error-report.cjs` now builds `husk-diagnostics-YYYYMMDD-HHMMSS.zip` under `%AppData%\Husk\reports\` (with collision suffixes) containing `report.md`, optional sanitized `husk.log` (newest 1,000 lines / up to 256 KB, opt-in), `diagnostics.json`, `settings-summary.json` (safe prefs/schedule/retention/folder counts only), `README.txt`, and optional opt-in `screenshot.png` from `webContents.capturePage()`. Paths, usernames, destinations, keys, secrets, and library names are redacted from every entry and from the issue body/URL. The GitHub body is a professional template (What happened / Steps to reproduce / Expected / Actual / compact Environment table / Diagnostics attach note) with no inline log dump. The dialog previews that body, shows bundle entry chips and log line/byte counts, toggles logs and screenshot, copies issue text, saves the zip, exposes `Show bundle`, and `Open GitHub issue` auto-saves the zip first then opens the prefilled `Ice54/Husk` issue and reminds the user to drag the zip in (GitHub cannot attach files from a URL). Settings copy, READMEs, `API.md`, and `.github` issue/PR templates were updated. Verified with 93 unit tests, typecheck, `dist:installer`, and a packaged CDP smoke (dialog semantics/focus, preview without raw logs, logs/screenshot toggles, saved zip extracted with Windows `Expand-Archive` and all entries/redaction/PNG validated, clean clipboard copy, Escape focus restore, Open GitHub issue auto-save + browser launch, no console errors, cleanup, unchanged real settings hash). Not verified in the smoke: clicking `Show bundle` in Explorer, visual GitHub page/login render, and the manual Windows checklist items below.

### 11. Diagnostics smoke-test hygiene (2026-12-17)

- **R-018 / W-017:** the earlier packaged smokes clicked the real `Open GitHub issue` button and left prefilled Firefox tabs plus report text on the clipboard, and the R-016 verification left a test issue (#1) on `Ice54/Husk`. Closed issue #1 as a test report. Added a test-only `HUSK_SMOKE_OPEN_EXTERNAL_LOG=<file>` guard in `main.cjs` so `openErrorReportIssue` appends the generated URL as JSON instead of calling `shell.openExternal`; normal runs still open the default browser. Documented the hook in `desktop/README.md`. Updated the temp packaged smoke script to set the guard, verify exactly one recorded `https://github.com/Ice54/Husk/issues/new` URL whose title/label/body match the dialog preview (one template copy, no logs/username), and restore the prior clipboard in cleanup. Rebuilt portable + installer and re-ran the full smoke: all 11 checks passed, no browser window opened, clipboard restored to empty, report zips/profile/temp log cleaned, real settings hash unchanged, zero console errors/exceptions. Unit tests, typecheck, and installer build also passed.

### 12. Clips viewer redesign and right-side edit dock (2026-12-24)

- **R-019 / W-018:** the owner shared a reference video-viewer screenshot (NVIDIA-overlay style) and asked for the Clips player to follow that format, with instant timeline jumps, mixed video/photo side-arrow navigation, click-to-mute/right-click audio mixer on the speaker icon, a right-side edit dock like real video editors, and a dynamic/resize-friendly layout tuned for 1920×1080 at 100% scaling. `clip-player.tsx` was rewritten into the reference layout: compact header (folder title, filename, metadata, specs, X), dark stage with a large translucent centre Play/Pause overlay while paused and circular prev/next arrows at the stage edges, and a single-row dock (play, pointer-capture timeline, time, speaker + compact master volume slider, labeled Edit, Show in folder, Delete). Timeline click/drag now hard-jumps by assigning `currentTime` and snapping playhead/fill/knob immediately (CSS transitions explicitly disabled); playback continues from the new point when playing, and a rAF loop tracks the playhead during playback only. Speaker left click toggles mute; right click (plus Shift+F10/ContextMenu, with the native menu prevented) opens an in-player audio mixer popover with master + per-track sliders, per-track audio-levels toggle/reset, and FFmpeg status/download. The Edit button toggles a closed-by-default right-side inspector dock with Trim (Set IN/OUT, markers/selection range, Play selection, Clear), Audio, Playback (speed 0.25×–2× and frame step), Export (Precise cut, Export trim, Save frame, FFmpeg status, saved-result actions) and shortcuts; it scrolls internally, docks beside the stage at wide widths, and becomes a scrimmed right slide-over with an icon-only Edit button at ≤1099px. `use-dialog.ts` gained a compatible optional `onEscape` callback so Escape closes the mixer/delete popover first, then the inspector, then the player; closing the inspector restores focus to Edit and the delete confirm focuses Cancel. Images reuse the header/stage/arrows with only Show in folder and Delete, and arrow keys navigate images. Popovers are absolute-positioned inside `.clip-player` and clamped via ResizeObserver because the player is a `container-type: size` containment context. New CSS uses container-query breakpoints (≤1400px reduced padding/slider, ≤1099px compact header/actions + overlay inspector, ≤840px condensed header + two-row dock, ≤600px compact heights, ≤720px full-window viewer) and caps the viewer at 1760×1000. No backend or IPC changes. Verified with 93 unit tests, typecheck, build, `dist:installer` (portable + `Husk-Setup.exe` rebuilt), and a 103-check packaged CDP smoke with an isolated temp profile/fixture covering the layout, instant seek/scrub/playback continuation, mute + mixer interactions and positioning, inspector controls and trim/speed/frame-step, nested Escape, mixed video/photo navigation, delete popover, responsive matrix down to 640×480, zero console errors/exceptions, and unchanged real settings hash. Not re-verified in this smoke: FFmpeg export button clicks in the new inspector, Show in folder/Open file clicks, and physical multi-monitor DPI changes.

### 13. Restore confirmations move in-app, stale log cleanup (2026-12-28)

- **R-021 / W-020:** the last three `window.confirm` prompts in Restore (delete an older saved version, start a restore when confirmation is enabled, retry failed components) were replaced with a shared accessible `ConfirmDialog` in `desktop/src/components/confirm-dialog.tsx`. It uses the existing dialog veil/panel styling and `useDialog` for focus trapping, Escape/backdrop cancellation and focus restoration, with Cancel rendered first and focused by default, `role="alertdialog"`/`aria-modal` and labelled title/message, and a danger confirm button for destructive actions. No `window.confirm` calls remain in the renderer; no backend or IPC changes. The stray `W-016` block in `REQUEST_LOG.md` was marked Done and the stale `W-008` lock was noted as released in `WORK_LOG.md` without deleting history. Verified with 93 unit tests, typecheck, `dist:installer` (portable + `Husk-Setup.exe` rebuilt 2026-12-28), and a 32-check packaged CDP smoke on an isolated two-version fixture covering dialog semantics/focus, Escape/Cancel/backdrop cancels with focus restore and no side effects, confirmed version delete, confirmed restore restoring marker files, failure-triggered Retry dialog cancel/re-run, zero native `window.confirm` calls, zero console errors/exceptions, unchanged real settings hash, and cleanup of the temp fixture/profile/destination and smoke-created restore safety copies.

### 14. Professional repository cleanup and v0.3.0 release (2026-12-28)

- **R-022 / W-021:** the owner asked to clean up the public GitHub repository so it looks professional. `README.md` was rewritten around the current Electron/Next.js app (logo/banner, badges, download links, real screenshots, features, quick start, backup layout, architecture, build/test commands, contributing/security links); stale C# migration checklists, WebView notes, old roadmap text, and outdated test counts were removed. `CONTRIBUTING.md` was rewritten for the current stack and boundaries without the historical C# language rules, `SECURITY.md` was added with private vulnerability reporting guidance, and `AGENTS.md`/`CLAUDE.md` were refreshed to match current architecture and open items. `.github/ISSUE_TEMPLATE/bug_report.md`, `feature_request.md`, `config.yml`, and `PULL_REQUEST_TEMPLATE.md` were cleaned up.
- **Brand assets and screenshots:** added `docs/assets/logo.svg`, `docs/assets/banner.svg`, `docs/assets/social-preview.svg`, `docs/assets/social-preview.png` and real packaged-app screenshots in `docs/screenshots/` (Home, Library, Restore versions/plan, Settings retention). Screenshots were captured from `desktop/release/portable/Husk.exe` at 1600x1000 with an isolated temp profile and a disposable six-game sample library (`D:\HuskDemo`) containing multiple backup versions; the Library capture filters to the sample custom folders, and no real save data, usernames, or personal paths are shown. The temp fixture/profile/shots and Edge profile were removed afterwards.
- **GitHub presentation and workflows:** updated the repository description and topics, disabled the unused Wiki and Projects tabs, enabled private vulnerability reporting, and deleted the stale closed test issue #1. CI workflow renamed to `CI` with read-only permissions, concurrency cancellation, a 45-minute timeout, named job, and 14-day artifact retention. Release workflow now verifies that the pushed tag matches `desktop/package.json`, zips the portable files at the archive root, generates `SHA256SUMS.txt`, and publishes the installer, portable zip, and checksums.
- **Release:** tagged `v0.3.0` on `c43c891` and published GitHub release `Husk v0.3.0` with `Husk-Setup.exe` (115,994,306 bytes), `Husk-portable.zip` (163,049,037 bytes), and `SHA256SUMS.txt` (checksums `94176bda...eaface3` and `a005fbc2...d96270`). Verified with `npm test` (93 passing), `npm run typecheck`, `npm run build`, local README link/asset checks, GitHub API metadata/issue checks, CI run 52302693155, and Release run 52302785033; both downloaded release assets matched `SHA256SUMS.txt`, and `Husk-portable.zip` has `Husk.exe` at the archive root. Real `%AppData%\Roaming\Husk\settings.json` SHA-256 stayed `f915cf14...bff8e7`; no Husk process was left running. Not verified: actually setting the GitHub social preview image (GitHub has no API for it; `docs/assets/social-preview.png` is ready for manual upload).

### 15. Low-visual-impact UX, mouse feedback, accessibility, and renderer performance (2026-12-30)

- **R-023 / W-022:** the owner approved the proposed low-visual-impact polish ("ok go do it but do have a log of whatever you did so claude doesnt halucinate"), keeping the dark UI/layout intact and leaving all backend/Electron/IPC code alone. `desktop/src/app/globals.css` gained forgiving hit areas (~32-42 px, 44-48 px for coarse pointers) without visual resizing, `:focus-visible` rings (not on mouse click), ~80-100 ms `:active` press feedback disabled under reduced motion, hover/cursor cues on `.ghead`/`.retention-option`, `user-select: none` on clickable controls, scoped `.sv.act:hover`, `body.modal-open` scroll locking, `--dim` lifted to `#8a8e82`, a 12 px floor for meaningful metadata text, and `content-visibility: auto` on cover group sections. Appearance/Theme stayed visually untouched.
- **Cover cards and lazy art:** `desktop/src/components/cover-grid.tsx` replaced the nested-interactive cover wrapper with a full-card Details button plus a sibling 40 px selection button, both named with the item title, right-click-safe; new `desktop/src/lib/art-cache.ts` provides a bounded 400-entry LRU renderer cache with in-flight dedupe and generation invalidation on Clear art cache / grid-key save; `CoverArt` lazily loads via `IntersectionObserver` (200 px margin) with a placeholder and `loading="lazy"`/`decoding="async"`, and `CoverArt`/`CoverGrid` are memoized.
- **Navigation, tabs, and copy:** `desktop/src/app/page.tsx` plus new `lib/use-tabs.ts` and `lib/plural.ts` wired real roving tabs (`aria-controls`, `tabpanel`, Left/Right/Home/End) for Library/Backups/Settings, navigation scroll-to-top + `document.title` + `h1` focus + polite announcement (with a `hasSettings`-gated title re-application to beat Next.js static metadata hydration), and guarded `Ctrl+F`/`Esc`/`Ctrl+1..5` shortcuts. Library distinguishes selected-in-view from total selected with Clear shown/Clear all selected, result counts, clear-search buttons, Escape-to-clear, Add folder empty-state actions, and pluralized text; disabled Back up has an explanation with fix links; Home has contextual next-step copy and a compact 3-step setup hint until the first backup; Restore has a compact jump bar; Settings gained per-section inline `Saving…`/`Saved`/error auto-save feedback while keeping explicit Save retention/schedule and clarifying retention applies after the next successful backup.
- **Performance and titlebar:** root re-renders no longer happen on every `log` event while Activity is hidden; selection arrays/counts/unread are memoized; toast/transient/inline-save timers are cleaned; `lastPage` persistence no longer calls `setSettings`; Library/Clips search use `useDeferredValue`; clip-player pointer/keyboard/animation listeners were audited and already had matched cleanup. `title-bar.tsx` wires guarded `onDoubleClick` to the existing `toggleMaximize()` IPC, and `use-dialog.ts` exports `useScrollLock()` for the notifications panel.
- **Verification:** `npm test` (93 passing), `npm run typecheck`, and `npm run dist:installer` passed; a 201-check packaged CDP smoke on a disposable fixture/isolated profile passed 201/201 with 0 console errors/exceptions and 26 screenshots across 1920x1080, 1280x800, 1280x720, and 980x640 at 100/150/200% DPR, reduced motion, coarse pointer, keyboard/mouse, focus/hit areas, lazy art/cache, long-task checks, and real OS titlebar double-click/edge resize. Double-click maximized and restored exactly once (native drag-region handling, no double-toggle); edge drag respected `minWidth: 980`. An isolated `art-cache.ts` behavior test and a final targeted packaged Settings probe passed. Real `%AppData%\Roaming\Husk\settings.json` SHA-256 stayed `42C54D2D...C3AD6`, real art stayed at its 300-file baseline, all temp artifacts were removed, and no Husk process remained. Honest caveat: the full 201-check smoke ran on the build immediately before restoring the original `−` glyph on the retention decrement button; the final build was verified by test/typecheck/installer plus the targeted Settings probe.

### 16. PowerTools suite parity: themes, all-tools installer, update checks, cleanup (2026-12-31)

- **R-024 / W-023:** the owner asked to fix typos/errors, make Husk open with a selectable theme chosen by a PowerTools all-tools installer, close parity gaps across Husk/Folio/Cull so they feel like one suite, and add in-app update checks to Cull and Folio. Husk gained Settings → Appearance theme choices **Husk Amber** (`dark`, default palette unchanged), **PowerTools Obsidian** (`obsidian`), and **PowerTools Alabaster** (`alabaster`), persisted as `preferences.theme` with `themeSource` (`default`/`user`/`suite`); `desktop/electron/services/suite-theme.cjs` reads the shared `%APPDATA%\PowerTools\suite-theme.json` contract written by the installer, fresh profiles inherit it, `themeSource: 'suite'` follows later suite updates, and any explicit in-app choice pins `themeSource: 'user'` so existing saved choices always win. The clip viewer keeps its cinema-dark tokens under the light theme. Husk's branded `icon.ico`/`icon.png`/`icon.svg` assets are used for the window and `package-win.cjs` stamps the portable `Husk.exe` icon + Ice54 version metadata with `resedit`; `Husk.iss` gained publisher/URL/version metadata, `SetupIconFile`, and an optional Inno `SignTool` hook (`HUSK_SIGNTOOL_*`), `dist-installer.cjs` passes the hook when configured, and `release.yml` has an optional Authenticode step.
- **Companion PowerTools repo:** added the all-tools Windows installer (`installer/PowerToolsSuite.iss`, `installer/build-alltools.cjs`, `installer/README.md`) that installs Folio, Cull, and Husk with icons/components, a suite theme wizard page writing the shared theme file, and optional signing; added `suite-theme.cjs` + `updates.cjs` and IPC/preload bridges to both desktop apps (Help → Check for Updates, GitHub release stream filtering `pdf-studio-v*` / `clean-sweep-v*` stable releases, safe release/asset URLs opened via the shell), About & Updates UI in both web apps with suite-theme seeding (Obsidian→dark, Alabaster→light for fresh profiles; saved localStorage wins), matte suite icons + metadata for Folio/Cull/all-tools, GitHub workflow `release-alltools.yml` (`suite-v*` attaches installer/checksums plus optional signing), unit tests in `tests/suite.test.cjs`, and typo/metadata/dead-file cleanup (`delete this`, unused `public/assets/aistudio/*`, stale docs, portal direct Husk/all-tools links, removed portal Google Fonts, corrected suite separator to `Husk · Folio · Cull`).
- **Verification:** Husk `npm test` 96/96, `npm run typecheck`, `npm run build`, and `npm run dist:installer` passed; packaged CDP smokes passed (Husk fresh suite theme Alabaster 6/6, existing saved theme win 3/3; Folio 6/6; Cull 6/6). `PowerTools-Suite-Setup.exe` compiled with Inno Setup 7.1.1 (289,325,276 bytes, Ice54 metadata + icon), silent install/uninstall verified in temp directories for all three apps (writing default `husk-amber`) and a pre-existing `powertools-obsidian` suite file (preserved), and Folio/Cull web lint+build plus PowerTools unit tests 5/5 passed. Folio/Cull portable exes were rebuilt after the icon config and verified (`Folio-Portable-win-x64.exe` 85,270,022 bytes, `Cull-Portable-win-x64.exe` 84,088,184 bytes; Ice54 metadata + suite icons inspected). Husk Obsidian/Alabaster Settings captures were reviewed visually (light background `rgb(248,249,250)` / dark `rgb(19,20,22)`, readable labels and controls). Real `%AppData%\Roaming\Husk\settings.json` SHA-256 stayed `42C54D2D...C3AD6`, real `art` stayed at 300 files, the two log lines added by the initial harness launch were removed from `%AppData%\Husk\husk.log`, temp artifacts removed, no leftover processes. **Additional verification (2027-01-01):** the live update-available UI was exercised on temp copies of the packaged Folio/Cull apps with their embedded `package.json` versions temporarily downgraded (Folio `1.0.0` → latest `1.1.0`; Cull `0.9.0` → latest `1.0.0`): About & Updates rendered the available version, publish date, release notes, and `Download installer` / `Open release page` buttons; `checkForUpdates` returned `updateAvailable: true` with GitHub-only release/asset URLs; 0 console errors; screenshots reviewed. Viewport/DPI emulation at 1×/1.25×/1.5×/2× and 1400×880 + 640×520 showed no horizontal overflow and update dialogs stayed inside the viewport; native window-shrink checks held minimum sizes (Folio/Cull ≥ 640×520, Husk ≥ 980×640 content / 996×648 outer). **Honest caveats:** all executables/installers are unsigned, so real SmartScreen reputation still requires a trusted certificate/Trusted Signing identity (signed-installer run skipped per owner request); physical multi-monitor DPI changes remain hardware-only and were not exercised.

---

## Architecture and design decisions (why things are the way they are)

1. **Electron + Next.js static export, not WebView2.**
   Early React exploration moved the UI to a local Electron shell with a statically exported Next.js App Router renderer (React 19). Electron bundles Chromium, removing the WebView2 dependency the C# build shipped and installed.
2. **Local Node backend behind narrow typed IPC.**
   `desktop/electron/main.cjs` owns windows, dialogs, filesystem access, and IPC validation. `desktop/electron/preload.cjs` exposes only `window.husk`; `desktop/src/types/husk.d.ts` is the renderer contract. The renderer never imports Node, Electron, or native APIs; context isolation stays on, `nodeIntegration` off, `sandbox` on.
3. **Local-first, no uploads.**
   Game/save/ROM/clip data never leaves the machine. Network is used only for optional cover art (Steam CDN, SteamGridDB, libretro) and FFmpeg download after consent. No telemetry.
4. **Legacy compatibility is a hard constraint.**
   Backup layout (`Husk\PC Games|Emulators|ROMs|Clips\...`), manifest fields, `_about.txt`, `_catalog.txt`, and compressed `_integrity.jsonl.gz` match legacy Husk/GameVault behavior. Legacy `GameVault` backup folders/manifests and `%AppData%\GameVault` settings are still read (including UTF-8 BOM manifests).
5. **Scans must never hang the UI.**
   Scanning is serialized against a non-blocking UI, cached in gzip JSON at `%AppData%\Husk\scan-cache.json.gz` (24h TTL + fingerprint; cache version 2, scanner version 3), low-priority, and invalidated by watchers on library folders and drive changes. Scan generations ignore stale results.
6. **Media only through an allowlisted protocol.**
   Clip playback uses `husk-media://local/<encoded-path>` with byte ranges and an allowlist built from `husk:clips:files`. FFmpeg extracts/mixes audio locally into cached files; originals are never modified. Per-track volume controls are an opt-in mixing mode.
7. **Transfers are controllable.**
   Backup/restore share `job-control.cjs` for pause/resume/cancel (checkpointed at file copies). Restore validates that manifest paths stay inside the backup folder and refuses to restore into the backup itself; optional safety copies protect existing saves.
8. **One installer, upgrade-in-place.**
   The new Inno Setup installer reuses the old AppId so existing Husk/GameVault-era installs upgrade over the old directory and remove obsolete WebView2 files. Privileges require lowest by default, with an override dialog.
9. **Same build in CI and local.**
   `npm test`, `npm run typecheck`, `npm run build`, `npm run dist:portable`, and `npm run dist:installer` are the whole pipeline; CI runs them on `windows-latest` and releases on `v*` tags.
10. **History is additive and legacy-readable.**
    The newest version of each item stays at the legacy item root so older Husk/GameVault readers and Explorer browsing still work. Older versions live in `.husk-history\<versionId>` beside the item; failed or cancelled writes stage in `.husk-work\<versionId>` and never replace the current copy. Pruning only runs after a successful backup and never deletes the latest version, pinned versions, or the last remaining version.
11. **Restore is planned and explicit.**
    Restore never runs blind: `planRestore` builds a dry-run plan (targets, conflicts, safety copies, blocked reasons) that the UI shows before execution. Restoring does not delete backup versions unless the user explicitly enables delete-after-restore, and cleanup skips pinned versions and failed components.
12. **Error reports are local, sanitized, and opt-in.**
    No telemetry or automatic upload. The report dialog previews a concise GitHub issue template without inline logs and builds a local sanitized diagnostics `.zip` (report, environment JSON, safe settings summary, optional log/screenshot, README). The user copies the issue text, saves the zip, and/or opens a prefilled GitHub issue and attaches the zip manually; nothing is uploaded automatically.
13. **The Clips viewer is self-contained and container-responsive.**
    The viewer is a `container-type: size` context, so its layout scales with the player box itself rather than only the window; popovers (mixer, delete confirm) are absolute-positioned inside `.clip-player` and clamped on resize instead of using portals, and the timeline hard-seeks with no transition animation. The right-side inspector is closed by default to keep the reference viewer chrome uncluttered and becomes a scrimmed slide-over on narrow widths.

---

## Request and work-log index

| Request | Summary | Status | Work entry |
| --- | --- | --- | --- |
| R-001 | Read CLAUDE.md, rename project, make repo GitHub-ready | Done | W-001 |
| R-002 | Push project to GitHub | Done | W-001 |
| R-003 | Replace old UI with a better frontend | Done | W-002 |
| R-004 | Allow an installer; work directly in `D:\Desktop\Husk` | Done | W-002 |
| R-005 | Show UI screenshots and explain changes | Done | W-002 |
| R-006 | Fix lag/"Not Responding" and apply theme everywhere | Done (needs real-world confirmation) | W-003 |
| R-007 | Re-read folder, confirm context, start request log | Done | W-005 |
| R-008 | How to add Claude to OpenCode | Done | W-005 |
| R-009 | Code with Claude + OpenCode together, each logging work | Done | W-005 |
| R-010 | Complete React/Node.js transfer (`desktop/`) | Done | W-004, W-006, W-007, W-009 |
| R-011 | See what changed, finish the port, leave a handoff note | Done | W-008, W-010 |
| R-012 | Make desktop the real build and delete the C# app | Done | W-011 |
| R-013 | Write complete history/timeline of the project | Done | W-012 |
| R-014 | Fix desktop UX problems; add schedule, notifications, preferences, updates, custom chrome, frontend/backend separation | Done | W-013 |
| R-015 | UI/UX overhaul, backup versions/retention (user-configurable >3), version-aware restore, error reports, transient status cleanup | Done | W-014 |
| R-016 | Clip editor/player polish + packaged verification of deep verify, job indicator, GitHub issue open, multi-version retention | Done | W-015 |
| R-017 | Diagnostics zip bundle + professional GitHub issue report/flow + tests/docs | Done | W-016 |
| R-018 | Diagnostics smoke-test hygiene and stray test issue cleanup | Done | W-017 |
| R-019 | Redesign Clips viewer to reference overlay format + right-side edit dock | Done | W-018 |
| R-020 | Clip viewer must not be crossed by window controls or overflow the window at any size | Done | W-019 |
| R-021 | Replace remaining `window.confirm` prompts in Restore with in-app dialogs + stale-log cleanup | Done | W-020 |
| R-022 | Professional GitHub repository cleanup (README, screenshots, templates, security, metadata, CI/release workflow) + v0.3.0 release | Done | W-021 |
| R-023 | Low-visual-impact UX, mouse-interaction, accessibility, and renderer-performance enhancements (renderer-only) | Done | W-022 |

Notes on older entries:
- W-004 in `WORK_LOG.md` was written by Claude observing an earlier unlogged slice; later entries (W-006+) cover the same files from the OpenCode side.
- W-008 in `WORK_LOG.md` remained marked `In progress` after Claude's session ended; its slice was finished in W-010.
- R-010/R-011 in `REQUEST_LOG.md` were originally marked `In progress`; the remaining slices completed in W-009/W-010/W-011.

---

## Verification ledger

### Verified (in this repo, as recorded)

- **`npm test`:** 93 tests passing after R-017, covering settings migration, drives, backup discovery/verification, scanners (games/emulators/ROMs/clips), art cache keys, backup writing (including copied game/save byte sizes), restore for all four kinds, Steam/Epic restore details, backup version retention/pruning/pinning/keep-all/latest-only, restore planning/component selections/version overrides/conflicts/safety/cleanup, error-report sanitization/redaction/bundle contents/save/collision/GitHub URL, ZIP writer CRC32/deflate/store/unsafe names, scan cache, job control, media protocol, FFmpeg helpers, Windows admin relaunch/cancel/failure behavior, backup scheduler due calculations/overrides/persistence/Task Scheduler args, notification persistence, update version comparison/lookup, and frontend/backend boundary + IPC contract checks - all using disposable temp folders.
- **TypeScript/build:** `npm run typecheck` and `npm run build` pass.
- **Packaging:** `npm run dist:portable` and `npm run dist:installer` pass; installer compiled with Inno Setup 7.1.1 and silently installed into a temp folder with expected files and no WebView2 DLLs.
- **Packaged-app smoke tests (CDP):** Library rendering/groups/modal/selection, Clips page, Settings/Activity/Backup/Restore pages, and real clip playback with two audio tracks and per-track sliders; frame capture produced a PNG. R-016 added packaged verification of the clip modal/keyboard/trim export/frame save/inline delete, deep SHA-256 verification (detects a flipped byte that quick size verification passes), active-job sidebar indicator and cleanup, multi-version retention (keep 3 prune, pin/unpin, current-version protection, Settings modes), and sanitized error-report preview/save plus a real prefilled GitHub issue tab opened in Firefox. R-017 added packaged verification of the diagnostics zip dialog: accessible dialog/focus/Escape restore, concise issue preview with Environment table and no raw logs, logs/screenshot opt-in toggles, Save writing a zip whose entries were extracted with Windows `Expand-Archive` (valid PNG, sanitized log, safe diagnostics/settings JSON, README), clean clipboard copy, Open GitHub issue auto-saving a zip and invoking the default browser, zero console errors/exceptions, cleanup of temp zips/profile, and unchanged real settings hash. R-019 added a 103-check packaged smoke of the redesigned Clips viewer on a temp fixture/profile: viewer structure and 1760×1000 sizing at 1920×1080, centre overlay and side arrows, single-row dock, instant timeline click/drag seek with 0s transitions and playback continuation, speaker mute/unmute and right-click/ContextMenu/Shift+F10 mixer with working master/per-track sliders and clamped positioning, right-side inspector sections with trim/speed/frame-step and nested Escape order, mixed video/photo arrow navigation with wrap and image keyboard nav, delete confirm focus/Cancel, responsive matrix at 1920×1080, 1536×864@125%, 1366×768, 1280×720@150%, 1024×700, 800×600 and 640×480 with no overflow/clipping, zero console errors/exceptions, and unchanged real settings hash. R-020 added a 298-check packaged smoke of the clip viewer owning the window: titlebar/notifications/toasts hidden while open and restored on close, viewer above all chrome, hit-testing at the old window-control positions, backdrop close/notification persistence, scroll lock/no scrollbar, and 20 sizes/DPRs from 3840×2160 to 300×300 (incl. 1920×1080 at 100/125/150/200% DPR, 1280×693, 980×640, 1280×360, 360×240) with all controls, inspector and popovers inside the player and viewport, no horizontal overflow, compact close-X restore, zero console errors/exceptions, and unchanged real settings hash. R-021 added a 32-check packaged smoke of the in-app Restore confirmations: alertdialog semantics/labels/focus, Escape/Cancel/backdrop cancel and focus restore, confirmed version delete, confirmed real restore, Retry dialog after a deliberately failed component, zero native `window.confirm` calls, zero console errors/exceptions, and unchanged real settings hash. R-023 added a 201-check packaged smoke of the renderer UX/mouse/accessibility/performance polish: dark UI unchanged, forgiving hit targets, reduced-motion and coarse-pointer rules, `:focus-visible` and no mouse-click focus ring, roving tabs and guarded shortcuts, selected-in-view counts/clear-search/Add folder empty states, inline auto-save statuses, Restore jump bar, lazy cover art and cache invalidation, zero long tasks, responsive layouts at 1920x1080/1280x800/1280x720/980x640 and 100/150/200% DPR, real OS titlebar double-click maximize/restore once and edge resize to `minWidth: 980`, 26 screenshots, zero console errors/exceptions, unchanged real settings hash (`42C54D2D...C3AD6`) and 300-file art baseline, and full temp cleanup; an isolated `art-cache.ts` test and final targeted packaged Settings probe also passed.
- **Real data validation:** backup + restore of an Epic game (Crashlands ~130 MB), mGBA (~107 MB), clip folder (Content Warning ~5.2 MB), a small GBA ROM, and a 5,611,009,601-byte Switch ROM (Super Mario Odyssey `.nsp`) to a custom folder with matching restored size and zero problems.
- **Repository and release (R-022):** `npm test` (93 passing), `npm run typecheck`, and `npm run build` passed after the docs/workflow cleanup; local README link and asset checks found no missing files. GitHub metadata was verified via API (description, 12 topics, Wiki/Projects off, Issues on, issue list empty, private vulnerability reporting enabled). CI run 52302693155 and Release run 52302785033 both succeeded; release `v0.3.0` is published with installer, portable zip, and `SHA256SUMS.txt`. Both downloaded assets matched their checksums, and the portable zip has `Husk.exe` at its root. The screenshot fixture and temp profile were deleted, the real `%AppData%\Roaming\Husk\settings.json` SHA-256 stayed unchanged (`f915cf14...bff8e7`), and no Husk process was left running.

### Not verified yet

- Running the **installed** app end-to-end on a clean Windows machine (including uninstall and upgrade over an old C# install).
- Triggering **Restart as administrator** from a non-elevated shell on the target machine.
- Huge 13–99 GB game restores on real data (disk-constrained here; the 5–16 GB ROM path is proven).
- Low-priority/resume behavior (`.gvpart`-style partial handling) for backup/restore.
- All clip codecs and long-running backup/restore jobs on slow/NAS destinations.
- Clicking diagnostics `Show bundle` in Explorer and visually checking the opened GitHub issue page/login (the packaged smoke verified the auto-save, notice, and browser launch).
- **Code signing:** the installer/executable is unsigned and will trigger SmartScreen warnings until signed. Signing hooks are in place (`HUSK_SIGNTOOL_*` / `WINDOWS_CERTIFICATE_*` for Husk and PowerTools), but actual SmartScreen reputation requires a real certificate or Trusted Signing account.
- **GitHub social preview:** the 1280x640 image is prepared at `docs/assets/social-preview.png`, but GitHub has no API for uploading the repository social preview; it still needs to be selected manually in the repository settings.

---

## Known gaps and roadmap

1. Validate on a clean Windows machine: install, launch, uninstall, upgrade from the old C# install, admin relaunch.
2. Code-sign the installer and executable once a trusted certificate/Trusted Signing identity is available (hooks are ready in `Husk.iss`, `dist-installer.cjs`, and the PowerTools installer/workflow).
3. Real large-game (13–99 GB) restore validation.
4. Resume/partial-file behavior and low-priority I/O for backup/restore are still open; pause/resume/cancel checkpoints exist.
5. Additional reliability work: scan cache invalidation review, migration tests, disposable end-to-end comparison against recorded legacy layouts, inventory metadata-walk timing on large/slow NAS backups, real scheduled-task run verification on Windows, and a real-hardware retention run with many versions on a slow/NAS destination.
6. Remaining UI polish: have the scanner report sizes for Custom-folder games in the Library (backups already record copied bytes); optional real-hardware review of the Obsidian/Alabaster themes; visual check of diagnostics `Show bundle` in Explorer and the GitHub page/login after `Open GitHub issue` remains.
7. Keep `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CLAUDE.md`, `CHANGELOG.md`, GitHub templates, and this history consistent with actual behavior.

---

## Where to look in the repo

- `requests/REQUEST_LOG.md` — every owner request, in order, with statuses.
- `requests/WORK_LOG.md` — append-only agent work log with file locks and verification notes.
- `requests/FRONTEND_BACKEND.md` — frontend→backend handoff queue.
- `CHANGELOG.md` — dated, user-facing change notes.
- `desktop/` — the only build target (`desktop/src` renderer, `desktop/electron` Node backend/preload IPC, `desktop/installer`, `desktop/scripts`, `desktop/tests`).
- Git history — last C# version at `6b5b325`; removal at `5c79973`.
