# Changelog

## 2026-12-31 (Selectable suite themes, all-tools installer integration, signing hooks)

### Added
- **Selectable Husk themes:** Settings → Appearance now offers **Husk Amber** (default, unchanged dark palette), **PowerTools Obsidian** (matte dark with pewter-slate accents), and **PowerTools Alabaster** (light). Themes are stored as `preferences.theme` with `themeSource` (`default`/`user`/`suite`); the clip viewer keeps its cinema-dark tokens under the light theme.
- **PowerTools all-tools theme seeding:** first-run Husk reads `%APPDATA%\PowerTools\suite-theme.json` written by the PowerTools all-tools installer (`husk-amber`, `powertools-obsidian`, `powertools-alabaster`). Existing saved settings are never overwritten; choosing a theme in Husk overrides and pins it.
- **Signing hook and installer metadata:** `Husk.iss` now carries Ice54 publisher/URL/version metadata and an optional Inno Setup `SignTool` hook (`HUSK_SIGNTOOL_NAME` / `HUSK_SIGNTOOL_COMMAND`); `dist-installer.cjs` passes the hook when both env vars are set and still builds unsigned installers otherwise. The release workflow has an optional Authenticode signing step for `WINDOWS_CERTIFICATE_BASE64` / `WINDOWS_CERTIFICATE_PASSWORD` secrets.
- **Branded executable and installer:** packaged `Husk.exe` now uses the Husk `.ico`/PNG asset (window icon too) and carries Ice54 version/company/description metadata via `resedit`; `Husk-Setup.exe` uses the Husk icon and version metadata.

### Verified
- `npm test` (96 passing, including suite-theme seeding/follow/override/invalid cases), `npm run typecheck`, `npm run build`, and `npm run dist:installer` (portable + installer rebuilt with Inno Setup 7.1.1; `Husk.exe` and `Husk-Setup.exe` metadata/icons inspected).
- Packaged CDP smoke on `desktop/release/portable/Husk.exe` with isolated temp `--user-data-dir` profiles: fresh profile inherited `powertools-alabaster` as `alabaster`/`themeSource: 'suite'`, Settings showed the active theme, selecting Obsidian immediately applied and persisted `theme`/`themeSource: 'user'`; an existing `themeSource: 'user'` profile kept `dark` when the suite file offered `powertools-obsidian`; 0 console errors. Obsidian and Alabaster Settings captures were reviewed visually. The PowerTools all-tools installer (`PowerTools-Suite-Setup.exe`) was built and verified with the seeded theme file (preserved `powertools-obsidian`) and default (wrote `husk-amber`), installing/uninstalling Folio + Cull + Husk cleanly in a temp directory.
- Real `%AppData%\Roaming\Husk\settings.json` SHA-256 stayed `42C54D2D528A60D776C85D6D529F384DEF2C3B07252D2BFB6EC5EB26BA1C3AD6`, real `art` stayed at its 300-file baseline, and all temp profiles/fixtures/installers were removed with no leftover processes. Not verified: actual SmartScreen reputation (unsigned; requires a real code-signing certificate/Trusted Signing identity).

## 2026-12-30 (Low-visual-impact UX, mouse feedback, accessibility, and renderer performance)

### Changed
- **Forgiving mouse targets without changing the dark UI:** enlarged hit areas for cover checkboxes (40 px), titlebar/caption controls (42 px), toast/panel/icon/chip/clip-dock controls (~32-36 px), and 44-48 px coarse-pointer rules; added `:focus-visible` rings (no ring on mouse click), subtle `:active` press feedback disabled under reduced motion, hover/cursor cues on group headers and retention options, `title` + `aria-label` on icon-only buttons, right-click protection on cover cards, and background scroll locking under all dialogs/panels. Lifted `--dim` to `#8a8e82` and raised meaningful metadata/status text to a 12 px floor (10-11 px only for uppercase eyebrows/section labels). Appearance/Theme was left visually untouched.
- **Accessible cards, tabs, and navigation:** cover cards no longer nest interactive elements - a full-card Details button and a sibling selection button with item-specific names replace the old clickable wrapper; Library, Backups, and Settings tabs use real roving `tabIndex` with Left/Right/Home/End, `aria-controls`, and `tabpanel` wiring; page navigation scrolls to top, updates `document.title` (`<Page> — Husk`), focuses the heading, and announces politely; guarded `Ctrl+F`/`Esc`/`Ctrl+1..5` shortcuts never fire while editing a field.
- **Clearer Library, Home, Restore, and Settings:** separate selected-in-view vs total-selected counts with Clear shown/result count, clear-search buttons and Escape-to-clear, direct Add folder empty-state actions, proper pluralization, an explanation plus fix links when Back up is disabled, contextual Home next-step copy with a compact 3-step setup hint until the first backup, a compact Restore selection summary/jump bar, and per-section inline `Saving…`/`Saved`/error auto-save status in Settings while keeping explicit Save retention/schedule and clarifying retention applies after the next successful backup.
- **Renderer performance:** stopped `log` events from re-rendering the root when Activity is hidden, memoized selection arrays/counts/unread, cleaned toast/transient/inline-save timers, avoided `setSettings` on `lastPage` updates, lazy-loaded cover art with `IntersectionObserver` and a bounded 400-entry LRU renderer cache invalidated on Clear art cache, memoized `CoverArt`/`CoverGrid`, deferred Library/Clips search with `useDeferredValue`, and applied `content-visibility: auto` to group sections. Titlebar double-click-to-maximize uses the existing IPC; real OS double-click was verified to toggle exactly once. No backend, Electron, or IPC changes.

### Verified
- `npm test` (93 passing), `npm run typecheck`, and `npm run dist:installer` (fresh Next.js build, portable app, Inno Setup 7.1.1 installer).
- 201/201 packaged CDP checks passed on a disposable fixture/isolated profile (0 console errors/exceptions, 26 screenshots) across 1920x1080, 1280x800, 1280x720, and 980x640 at 100/150/200% DPR, reduced motion, coarse pointer, keyboard/mouse, focus/hit-area, lazy art/cache, long-task, and real OS titlebar double-click/edge-resize checks; an isolated `art-cache.ts` behavior test and a final targeted packaged Settings probe also passed.
- Real `%AppData%\Roaming\Husk\settings.json` SHA-256 and 300-file art cache unchanged; all temporary fixture/profile/backup/screenshot artifacts removed; no Husk processes left running.

### Changed
- **README and contributor docs:** rewrote `README.md` for the current Electron/Next.js app with logo/banner, badges, download links, real app screenshots, feature overview, quick start, backup layout, architecture, build/test instructions, and contributing/security links. Removed stale C# migration, WebView, old-roadmap, and outdated test-count text. Rewrote `CONTRIBUTING.md` for the current stack and IPC boundaries, added `SECURITY.md`, and refreshed `AGENTS.md`/`CLAUDE.md`.
- **Brand assets and screenshots:** added `docs/assets/logo.svg`, `docs/assets/banner.svg`, `docs/assets/social-preview.svg`, `docs/assets/social-preview.png`, and packaged-app screenshots under `docs/screenshots/` (Home, Library, Restore versions/plan, Settings retention). Screenshots were captured with an isolated temp profile and a disposable six-game sample library; no real save data, usernames, or personal paths are shown.
- **GitHub templates:** cleaned up the bug report, feature request, and pull request templates and added an issue-template chooser (`config.yml`) linking to downloads, docs, and private vulnerability reporting.
- **CI and release workflows:** renamed the build workflow to `CI` with read-only permissions, concurrency cancellation, a 45-minute timeout, and 14-day artifact retention. The release workflow now verifies that the tag matches `desktop/package.json`, places portable files at the zip root, generates `SHA256SUMS.txt`, and publishes installer, portable zip, and checksums together.
- **GitHub repository presentation:** updated the description and topics, disabled the unused Wiki and Projects tabs, enabled private vulnerability reporting, and deleted the old closed test issue #1.
- **Release:** published `v0.3.0` with `Husk-Setup.exe`, `Husk-portable.zip`, and `SHA256SUMS.txt`.

### Verified
- `npm test` (93 passing), `npm run typecheck`, and `npm run build`.
- CI run 52302693155 and Release run 52302785033 succeeded; release `v0.3.0` assets were downloaded and matched `SHA256SUMS.txt`, `Husk-portable.zip` contains `Husk.exe` at its root, and local README link/asset checks passed.
- Screenshot fixture/profile and temp assets cleaned; real `%AppData%\Roaming\Husk\settings.json` SHA-256 unchanged; no Husk process left running.
- Not verified: GitHub social preview upload requires the repository settings web UI (`docs/assets/social-preview.png` is ready).

## 2026-12-28 (Restore confirmations use in-app dialogs)

### Changed
- **Restore confirmations are in-app dialogs:** deleting an older saved version, starting a restore (when confirmation is enabled) and retrying failed components no longer use the browser/Electron `window.confirm` popup. They now use a shared accessible confirmation dialog (`role="alertdialog"`, `aria-modal`, labelled title and message) styled like the rest of Husk, with Cancel focused by default, focus trapping/restoration, Escape/backdrop/Cancel dismissal, a danger button for deleting a version (and for restores that replace existing targets) and a primary button for retry. The `Restore` and `Retry` confirmations still respect the "Confirm before restoring" preference; deleting a saved version always asks. No `window.confirm` calls remain in the renderer. No backend or IPC changes.
- **Log cleanup:** the stray `W-016` block in `requests/REQUEST_LOG.md` is marked Done (completed as W-016 in `WORK_LOG.md`, duplicate of R-017) and the stale `W-008` work-log lock is noted as released because its slice was completed in W-009/W-010.

### Verified
- `npm test` (93 passing), `npm run typecheck`, `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; `desktop/release/portable` and `Husk-Setup.exe` rebuilt 2026-12-28).
- Packaged-app CDP smoke on the portable build with an isolated temp profile and two-version fixture: 32/32 checks passed - dialog semantics/labels/focus for all three prompts, Escape/Cancel/backdrop cancellation with focus restoration and no side effects, confirmed version delete, confirmed real restore with file verification, failure-triggered Retry dialog cancelling and re-running the restore, zero `window.confirm` calls, zero console errors/exceptions, and unchanged real settings hash. Temp fixture/profile/destination and smoke-created safety copies cleaned.

## 2026-12-25 (Clip viewer owns the window and stays inside it at any size)

### Changed
- **Clip viewer hides app chrome while open:** while the Clips viewer/player is mounted, the custom title bar (notification bell, minimize, maximize, close and drag strip), notifications panel and global toast stack are hidden, background page scrolling and its scrollbar are locked, and the viewer sits above all app chrome (`z-index: 120` vs titlebar 80, notifications 90, toasts 100). Window controls and other app elements can no longer draw over, ghost through or steal clicks from the viewer; closing the viewer restores the title bar, notifications and scrolling automatically.
- **Viewer cannot leave the window:** the player now sizes against the overlay's content box (`min(1760px, 100%)` × `min(1000px, 100%)` with max-width/max-height/min constraints) instead of `100vw`/`100vh`; the main area clips overflow, and stage minimum height scales with viewer height.
- **Small and extreme window hardening:** new container-query rules for short heights (≤460px and ≤240px) and narrow widths (≤420px) shrink the header, icon, close button, dock buttons, Edit toggle, centre play button and side arrows, hide the Edit label, collapse inspector grids/trim/export actions to one column, narrow the inspector and popovers, and let the stage shrink to zero on very short windows; the full-window ≤720px mode uses `width/height: 100%`; popover placement no longer applies minimum-size floors larger than the player. No backend or IPC changes.

### Verified
- `npm test` (93 passing), `npm run typecheck`, `npm run build`, and `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; `desktop/release/portable` and `Husk-Setup.exe` rebuilt 2026-12-25).
- Packaged-app CDP smoke on the portable build with a fresh isolated temp profile and clip fixture: 298/298 checks passed over 20 window size/DPR combinations (3840×2160, 2560×1440, 1920×1080 at 100/125/150/200% DPR, 1536×864@125%, 1366×768, 1280×720@150%, 1280×693, 1024×700, 980×640, 960×540, 800×600, 640×480, 480×360, 360×640, 1280×360, 360×240, 300×300): app title bar/notifications/toasts hidden and below the viewer, old titlebar hit points land on the viewer, backdrop click over the old titlebar area closes and restores chrome, notifications open before the viewer are hidden and restored after close, no page scrollbars, player/header/stage/dock/buttons/centre play/arrows/inspector/mixer/delete popovers all inside the player and viewport, no horizontal overflow, usable stage, close X hit-test and compact-size chrome restoration, zero console errors/exceptions, real settings hash unchanged. Screenshots reviewed. Not verified in this smoke: physical multi-monitor DPI changes beyond CDP device-scale emulation.

## 2026-12-24 (Clips viewer redesign, right-side edit dock, instant timeline jump)

### Added
- **Reference-style Clips viewer:** Library → Clips now opens a dark overlay-style viewer with a compact header (folder title, filename, item/clip metadata, resolution/size, close button), a full-width stage with a large translucent centre Play/Pause button while paused and circular previous/next arrows at the stage edges, and a single-row bottom dock (play, timeline, time, speaker + compact master volume slider, **Edit**, Show in folder, Delete). The viewer caps at 1760×1000 and fills a 1920×1080 window at 100% scaling.
- **Right-side editing inspector dock:** the **Edit** button toggles a collapsible right-side dock (closed by default) with Trim (Set IN/OUT, IN/OUT readout, selection range, Play selection, Clear), Audio (master + per-track levels, per-track mixing toggle/reset), Playback (speed 0.25×–2×, frame step), Export (Precise cut re-encode checkbox, Export trim, Save frame, FFmpeg status/download, saved-result card with Show in folder / Open file), and shortcut notes. It scrolls internally, stays docked at wide sizes, and becomes a right slide-over with scrim on narrower windows.
- **Audio mixer popover:** left-clicking the speaker icon mutes/unmutes; right-clicking it (or Shift+F10 / ContextMenu) opens an in-player audio mixer popover with master and per-track sliders, per-track audio-levels toggle, Reset, and FFmpeg status/download. The native context menu is suppressed; popovers are clamped inside the player and reposition on resize.

### Changed
- **Instant timeline seek:** clicking or dragging the timeline hard-jumps playhead, fill, knob and time to the pointer position with no easing/glide or catch-up animation; dragging scrubs while captured and playback continues from the new point when playing.
- **Mixed video/photo navigation:** the side arrows (and PageUp/PageDown, or arrow keys for images) move through videos and photos in the clip folder with wrap-around. Image mode reuses the header/stage/arrows and shows only Show in folder and Delete.
- **Delete confirmation:** Delete opens an in-player confirmation popover with Cancel focused; nested Escape closes the mixer/delete popover first, then the inspector, then the player. Closing the inspector restores focus to Edit.
- **Responsive viewer:** container-query breakpoints shrink gutters and slider width (≤1400px), hide the spec/inline master slider, make Edit icon-only and turn the inspector into a scrimmed slide-over (≤1099px), condense the header and split the dock into two rows (≤840px), compact heights (≤600px), and use a full-window viewer on ≤720px viewports.
- `useDialog` accepts an optional `onEscape` callback so nested layers can consume Escape before the dialog closes. No backend or IPC changes.

### Verified
- `npm test` (93 passing, including renderer-boundary and IPC contract tests), `npm run typecheck`, `npm run build`, and `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; `desktop/release/portable` and `Husk-Setup.exe` rebuilt 2026-12-24).
- Packaged-app CDP smoke on the portable build with an isolated temp profile and clip fixture: 103/103 checks passed (viewer/dialog structure and 1760×1000 sizing at 1920×1080, centre overlay, side arrows, single-row dock, instant timeline click/drag seek with 0s transitions and playback continuing while playing, speaker mute/unmute, mixer popover via right-click/ContextMenu/Shift+F10 with prevented native menu and working master/per-track sliders, nested Escape order, right inspector sections and trim/speed/frame-step controls, mixed video/image navigation with wrap and image keyboard nav, delete popover focus/Cancel, responsive matrix at 1920×1080, 1536×864@125%, 1366×768, 1280×720@150%, 1024×700, 800×600 and 640×480 with no overflow/clipping and popovers clamped inside the player/viewport, zero console errors/exceptions, real settings hash unchanged). Not verified in this smoke: FFmpeg trim/frame export clicks inside the new inspector (IPC untouched; R-016 verified exports), Show in folder/Open file clicks, and real multi-monitor DPI changes beyond CDP emulation.

## 2026-12-17 (diagnostics smoke-test hygiene)

### Changed
- **Browser-free smoke hook:** `HUSK_SMOKE_OPEN_EXTERNAL_LOG=<file>` makes `openErrorReportIssue` append the prefilled GitHub URL as a JSON line instead of calling `shell.openExternal`; normal runs are unchanged. Documented in `desktop/README.md`.
- **Smoke cleanup:** the packaged diagnostics smoke now records and verifies the exact issue URL/body (one template copy, matches the preview, no logs/username), restores the previous clipboard in cleanup, and leaves no report zips/profile behind. Closed stray GitHub test issue #1 (`Problem report from Husk`) opened during earlier verification.

### Verified
- `node --check`, `npm test` (93 passing), `npm run typecheck`, `npm run dist:installer` (portable + installer rebuilt 2026-12-17 12:56), and a packaged CDP smoke with `HUSK_SMOKE_OPEN_EXTERNAL_LOG` set: all 11 checks passed, exactly one external URL recorded with title/body matching the preview, no browser window opened, clipboard restored to its previous empty state (verified after smoke), no new report zips or temp dirs left, real settings hash unchanged, zero console errors/exceptions. GitHub issue #1 confirmed closed.

## 2026-12-17 (diagnostics zip bundle and professional GitHub issue report)

### Added
- **Local diagnostics zip bundle:** the problem-report dialog now builds `husk-diagnostics-YYYYMMDD-HHMMSS.zip` under `%AppData%\Husk\reports\` (with `-2`, `-3`, ... suffixes on collision). The archive contains `report.md` (structured template + environment summary), optional sanitized `husk.log` (opt-in, newest 1,000 lines / up to 256 KB), `diagnostics.json` (app/Electron/Chromium/Node versions, OS/arch/locale, admin/packaged, FFmpeg, schedule/retention summary; no paths or library names), `settings-summary.json` (safe settings subset, folder counts only), `README.txt` (what is inside and how to attach it), and optional opt-in `screenshot.png` captured with `webContents.capturePage()`. Implemented with a dependency-free ZIP writer (`zip.cjs`, CRC32 + deflate).
- **Professional issue flow in the dialog:** preview is a concise GitHub issue template (What happened / Steps to reproduce / Expected behavior / Actual behavior / compact Environment table / Diagnostics note) with no inline log dump; bundle summary chips show entries and log line/byte counts. Actions: `Copy issue text`, `Save diagnostics .zip`, `Show bundle` after saving, and `Open GitHub issue` which saves the zip first, opens the prefilled issue, and reminds the user to drag the zip into the issue (GitHub cannot attach files from a URL). Settings card copy, `README.md`, `desktop/README.md`, `.github/ISSUE_TEMPLATE/bug_report.md`, and `.github/PULL_REQUEST_TEMPLATE.md` were updated.

### Changed
- **Error-report contract:** `previewErrorReport` returns `{ report, issueBody, title, githubUrl, includeLogs, includeScreenshot, bundle: { filename, entries, logLines, logBytes } }`; `saveErrorReport` writes the zip and returns `{ ok, path, directory, filename, entries, logLines, logBytes, issueBody, report }`; `API.md`, preload, `husk.d.ts`, and `husk-api.ts` stay in sync. Logs are read from the tail of the real `husk.log` and sanitized (paths, usernames, destinations, keys, secrets) across every bundle entry and the issue body.
- **Privacy:** nothing is uploaded automatically; reports stay local and are sanitized before preview, and the user attaches the zip manually on GitHub.

### Verified
- `npm test` (93 passing; new `zip.test.cjs` checks signatures, deflate/store, CRC32, UTF-8 names, unsafe names; expanded `error-report.test.cjs` checks bundle entries, redaction in every file, no log dump in issue body/URL, log caps, settings/diagnostics safety, save/collision behavior).
- `npm run typecheck` and `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; portable folder and `Husk-Setup.exe` rebuilt 2026-12-17).
- Packaged-app CDP smoke on `desktop/release/portable/Husk.exe` with a temp profile: dialog semantics/focus, concise preview with Environment table and no logs/secrets, logs off/on and opt-in screenshot previews, Save wrote one zip whose contents were extracted with Windows `Expand-Archive` (5 text files + real PNG, sanitized log, valid diagnostics/settings JSON, README attach steps), clipboard copy notice + clean clipboard text, Escape closes and restores focus to the trigger, and `Open GitHub issue` auto-saved a second zip, showed its path/Show bundle, and launched the default browser. No console errors or exceptions; temp zips/profile removed; real `%AppData%\Roaming\Husk\settings.json` hash unchanged. Not verified in this smoke: clicking `Show bundle` in Explorer, visual rendering of the GitHub page/login, and the manual Windows checklist (clean install/uninstall/upgrade, UAC restart, real Task Scheduler run, huge/slow-destination runs, code signing).

## 2026-12-17 (clip player polish, backup size fix, R-015 packaged verification)

### Added
- **Polished clip player/editor** in Library → Clips: accessible fixed-height dialog with focus trap, Escape close, and focus restore; SVG transport icons; keyboard shortcuts (Space/K play/pause, J/L seek, arrows ±5s, Shift+arrows ±1s, `,`/`.` frame step, I/O set in/out, X clear marks, P play selection, M mute, Home/End, Esc); custom scrubber timeline showing trim range and IN/OUT markers; play-selection stops at the OUT mark; richer metadata (resolution, duration, size, date, audio tracks); per-track audio mix with reset; previous/next clip navigation; inline delete confirmation (no native `confirm`, moves to Recycle Bin); last-export banner with `Show in folder` / `Open file`; refreshed file list after export; status-colored footer; accessible details modal and SVG check rows; transient/notification icons use SVG.

### Fixed
- **Custom-folder backups reported 0 B:** `backup.cjs` now records `manifest.gameSize` and save sizes from the bytes actually copied, so backup lists and manifests show real sizes, and the log no longer prints a misleading `(0 bytes)`.
- **Dialog focus:** `useDialog` no longer steals focus from an already-focused element inside the dialog, so opening a video clip focuses the Play button instead of the header's previous-clip button.

### Verified
- `npm test` (85 passing, including backup byte-size assertions), `npm run typecheck`, and `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; portable and `Husk-Setup.exe` rebuilt).
- Packaged-app CDP smokes: clip modal accessibility/keyboard/trim/export/delete/layouts; deep SHA-256 verification catching a corrupted byte while quick verification only checks sizes; sidebar active-job indicator during a real backup; real multi-version retention (Settings modes, keep 3 pruning, pin/unpin, current-version delete rejection); sanitized error-report preview, local save, and a real prefilled GitHub issue tab opened in Firefox. See `requests/WORK_LOG.md` W-015 for details and caveats.

## 2026-12-15 (UI/UX overhaul, backup versions + retention, version-aware restore, error reports)

### Added
- **5-destination navigation:** Home, Library (Games / Emulators / ROMs / Clips tabs), Backups (Back up / Restore tabs), Activity, and Settings. Clips keep the existing browser/player inside the Library tab; clip editor polish is still deferred.
- **Tokenized theme layer:** semantic CSS tokens for colors, radii, shadows, spacing, and typography, with Segoe UI Variable / Segoe UI and swappable `[data-theme]` blocks. No component CSS needs to change to add a theme.
- **Transient status and global job indicator:** scan/status messages appear in a small contextual bar that auto-dismisses after a few seconds, clears on navigation, and never piles up between menus. Durable events stay in notifications/Activity, and active backups/restores show a pulsing job indicator with a view shortcut in the sidebar.
- **Backup versions and retention:** each successful backup adds a dated version per item. The newest copy stays at the legacy-compatible item root; older versions live under `.husk-history\<versionId>` and work is staged in `.husk-work\<versionId>` before an atomic promotion. Default retention is the latest **3** versions per item, and Settings → Versions & retention lets the user keep any count from 1 to 100 (quick presets 1/3/5/10/25/50), keep only the latest, or keep all versions. Versions can be pinned and old versions deleted individually; pruning runs only after a successful backup and never deletes pinned versions, the current version, or the last remaining version. Failed backups do not prune. Scheduled backups now create dated versions too.
- **Deep verification:** optional per-file SHA-256 hashes at backup time (`Deep verify new backups`) and on-demand deep verification in Restore; legacy backups without hashes fall back to inventory/size checks.
- **Staged restore workspace:** choose backups → preset (Full / Saves & settings / Game files / Custom) or individual components → version timeline per item → optionally override the version for a specific component → setup (original/custom target, merge/replace conflict mode, safety copies, clip custom target, opt-in delete-after-restore) → dry-run plan preview with targets, conflicts, safety copies, blocked reasons, and warnings → progress → structured per-item/component results with retry for failed components. Restoring never deletes backup versions unless delete-after-restore is explicitly enabled, and pinned versions are skipped by cleanup.
- **Local error reports:** Settings → System / error dialog builds a sanitized report (app, OS/arch/admin, FFmpeg, schedule, recent logs opt-in) with usernames, paths, and secret-like values redacted; the user can copy it, save it under `%AppData%\Husk\reports\`, or open a prefilled GitHub issue at `Ice54/Husk`. Nothing is uploaded automatically.
- **Tests and docs:** new retention, restore-plan, and error-report tests; `desktop/API.md` documents the new retention, version, deep-verify, restore-plan, job-state, and error-report IPC.

### Changed
- `backup.cjs` / `backup-service.cjs` / `restore.cjs` / `settings.cjs` now understand version history, component catalogs, per-component overrides, conflict modes, safety copies for clips, and structured results while preserving the legacy folder/manifest layout.
- Settings startup pages and notifications map legacy `clips`/`backup`/`restore` page names to the new destinations.

### Verified
- `npm test` (85 passing, including retention/restore-plan/error-report), `npm run typecheck`, `npm run build`, `node --check` on main/preload/services, and packaged-app CDP smoke test (see `requests/WORK_LOG.md` W-014).

## 2026-12-15 (desktop UX fixes, preferences, automatic backups, notifications)

### Added
- **In-app notification center and toasts:** bell button with unread dot in the top-right chrome, notification panel (`Mark all read`, `Clear`, action buttons), and short-lived toasts. Events include backup/restore complete, cancelled, or finished with problems; new games/emulators/ROMs/clips detected; administrator permission needed; update available; and automatic backup results. Stored locally in `%AppData%\Husk\notifications.json`.
- **Custom integrated window chrome (style B):** frameless Electron window with no native menu; minimize, maximize/restore, and close overlay the top-right of the app with a draggable top edge. New narrow `husk:window:*` IPC and `window-state` events.
- **Settings page with real sections:** Preferences (theme box with Dark only for now, startup page, backup/restore defaults, restore confirmation, auto update check), Backup schedule, Library & art (SteamGridDB key, art cache, folders), System (FFmpeg status/download, update check, administrator status/restart, data & log folder), and in-app About tab.
- **Automatic backups:** master toggle, daily/weekly/biweekly/monthly/custom-interval frequency, day/time, per-type (PC Games/Emulators/ROMs/Clips) and per-item overrides, fresh latest copy per item (no dated snapshots), optional `Run even when Husk is closed` via per-user Windows Task Scheduler (`Husk.exe --scheduled-backup`, no admin needed), “Check & run due backups now”, and last-run/task status.
- **Update check:** queries the latest GitHub release for `Ice54/Husk` (metadata only), notifies once per newer version, manual check in Settings → System, optional open release page in the browser. No auto-download/install.
- **Frontend/backend contract docs:** `desktop/API.md` documents every `window.husk` method, events, errors, and local data files. New boundary tests enforce no Node/Electron imports in `desktop/src/` and keep preload, `husk.d.ts`, `husk-api.ts`, and main IPC handlers in sync.
- **New tests:** scheduler due-date/override/persistence/task tests, notifications store tests, update version/check tests, restart-admin wait/cancel/failure tests, and boundary/contract tests.

### Fixed
- **Installer could ship a stale UI:** `npm run dist:installer` now runs a fresh `next build` before packaging and verifies `desktop/out/index.html` exists.
- **Activity and Settings were placeholders:** `ActivityView` and `SettingsView` are now actually rendered and wired to the local log/settings IPC; the stale “C# migration status” notice and “Clip playback is C#-only” copy are gone.
- **Restart as administrator silently closed Husk:** now waits for PowerShell/UAC to finish; on cancel/failure Husk stays open and shows the error; it only quits after the elevated launch succeeds (single-instance lock is released for handoff). Administrator explanation states why elevation is needed (protected write locations only), and access-denied backup/restore errors produce an “Administrator permission needed” notification with a restart action.
- **Removed noisy chrome:** default File/Edit/View/Window menu, “Desktop app” pill, permanent bottom “Local Node bridge connected…” status bar, and sidebar Administrator footer.

### Verified
- `npm test` (72 passing), `npm run typecheck`, `npm run build` (Next.js static export).

## 2026-12-15 (project history and timeline)

### Added
- `HISTORY.md`: complete narrative history/timeline of Husk — GameVault origin, C# WinForms/WebView2 phases, multi-agent coordination setup, the Electron/Next.js desktop port, installer/CI switch, real-data validation, and the removal of the legacy C# app — plus architecture decisions, request/work-log index, verification ledger, and known gaps/roadmap. Linked from `README.md`.

## 2026-12-14 (desktop Next.js/Electron port)

### Added
- **Clip playback in the desktop app** (Clips page): open a clip/image from a clip folder and play it locally inside Husk. Supports play/pause, seek, +/-5s, frame step, playback speed, master volume, mute, mark IN/OUT, and “Show in folder”. Playback uses a local `husk-media://` protocol with byte-range support; media paths are allowlisted by main and the renderer never gets direct Node/file access.
- **Multi-track audio mixing for clips**: for recordings with multiple audio tracks (e.g. NVIDIA/ShadowPlay game + mic tracks), Husk extracts embedded audio tracks locally with ffmpeg and plays them in sync with the video, fixing the “only one track plays / tracks not mixed” case.
- **Per-track volume controls (option)**: when a clip has multiple audio tracks, the player shows a **Per-track audio levels** option with a volume slider per track (plus master volume). Turning it off falls back to the video’s default audio.
- **Clip tools (desktop, ffmpeg-backed)**: download ffmpeg on demand (official gyan.dev essentials build, same source as the C# app), export a trimmed MP4 copy (uses selected track volumes when per-track mixing is enabled), and save the current frame as PNG. Original recordings are not modified.
- **IPC/services**: `husk:clips:audio` (probe/extract tracks), `husk:clips:export` (trim/frame), `husk:ffmpeg:status`/`husk:ffmpeg:download`; media service (`desktop/electron/services/media.cjs`) and ffmpeg service (`desktop/electron/services/ffmpeg.cjs`).

### Fixed
- **Packaged clip playback failure** (`MEDIA_ELEMENT_ERROR: Media load rejected by URL safety check`): switched media URLs to `husk-media://local/<encoded-path>` and enabled CORS for the privileged media scheme so Chromium accepts the stream.

### Verified
- `npm test` (45 passing), `npm run typecheck`, `npm run build`, `npm run dist:portable`.
- Packaged-app smoke test (CDP): real local clip played (`readyState` advanced, byte-range 206 response), two-track clip showed per-track sliders and two synced audio elements, frame save produced a PNG.

### Still C#-only / not ported yet
- Clip delete and full legacy clip-editor parity.
- Settings UI (SteamGridDB key/folder management), Activity/log UI, backup pause/low-priority I/O/resume.
- Real end-to-end restore/backup validation on large owner libraries (restore engine is ported and unit/smoke tested, but not run against large real backups).
- Full “entire project” parity is now complete; the legacy C# app has been removed (see the 2026-12-15 changelog section).

## 2026-12-14 (desktop port completion pass)

### Added
- **Backup/restore job controls**: pause/resume/cancel wired through Electron IPC and shared job control; backup/restore services honor checkpoints so long copies can pause.
- **Activity page**: local activity log (app data logs) with refresh/clear/open log folder; backup/restore/job events are recorded.
- **Settings page**: save/clear SteamGridDB key, clear cached art, add/remove library folders (games/emulators/ROMs/clips), open Husk data folder.
- **Clip delete**: move a clip and its sidecar (.json/.txt) files to the Recycle Bin from the player (confirmation required; blocked while backup/restore is running; path constrained to selected clip folder).
- **Library watcher**: desktop watches scanned library roots and notifies the UI when folders change so new installs/clips can be picked up by rescan.

### Verified
- `npm test` (47 passing, includes job-control test), `npm run typecheck`, `npm run build`.

### Still requires real validation
- Real end-to-end backup + restore on owner data (large Steam/Epic game, emulator, ROM, clip folder) and packaged-app smoke for this slice.

## 2026-12-15 (desktop installer, admin relaunch, real large-ROM restore)

### Added
- Windows installer for the desktop target: `desktop/installer/Husk.iss` and `desktop/scripts/dist-installer.cjs`; `npm run dist:installer` (needs Inno Setup 6/7 on PATH or `$env:ISCC`) produces `desktop/release/Husk-Setup.exe` plus the portable folder `desktop/release/portable`. The new installer reuses the old C# installer AppId so an existing install upgrades in place; the WebView2 Runtime files the old installer shipped are removed via [InstallDelete].
- "Restart as administrator" (sidebar): new `husk:app:isAdmin` / `husk:app:restartAdmin` IPC (via the new `desktop/electron/services/windows-admin.cjs`), the app state now includes an `admin` flag, and the renderer sidebar shows "Administrator" or a restart-as-administrator button.
- `desktop/tests/windows-admin.test.cjs`.

### Verified
- `npm test` (52 passing), `npm run typecheck`, `npm run build`, `npm run dist:installer`.
- Installer compiled with Inno Setup 7.1.1 and validated with a silent install to a temp folder: installed `Husk.exe`, Chromium/Electron files and `resources/app`; no WebView2 Runtime DLLs.
- Real large-ROM backup + restore: Super Mario Odyssey `.nsp` (5,611,009,601 bytes) backed up to a temp destination and restored into a custom folder; restored file size matched the original.
