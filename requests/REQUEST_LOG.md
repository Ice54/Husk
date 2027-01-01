# Husk request log

Every request the owner (Ice) makes is added here, in order, and stays here. Entries are never deleted or rewritten; only the **Status** and **Result** lines are updated as work progresses.

How it is used:
- **Roles.** Claude is the main **frontend developer** (`frontend/`, and the React renderer in `desktop/src/` when asked). Ice sometimes asks Claude for **backend** work too (`backend/`, `desktop/electron/`); those requests are logged the same way and tagged `backend`.
- **Before starting any request**, add an entry at the bottom with the next number. Quote the request in Ice's own words, then add a one-line interpretation if it is ambiguous.
- **When a frontend request needs a backend capability**, also open an `FE-###` item in `FRONTEND_BACKEND.md` and link it here. Do not edit the backend to work around it unless Ice asks for backend work.
- **Status values:** Open, In progress, Done, Partly done, Blocked, Dropped (with a reason).
- Keep secrets, tokens and private save paths out of this file.

## Entry template

```md
### R-### — Short title
- Date:
- Area: frontend | backend | both | docs | build
- Request (Ice's words):
- Status: Open
- Result / files changed:
- Follow-ups:
```

---

## Log

### R-001 — Read CLAUDE.md, find a better name, make the code GitHub-ready
- Date: 2026-12 (backfilled)
- Area: both, docs, build
- Request (Ice's words): "also find a better name and read claude md and make this code github ready" (uploaded GameVault zip)
- Status: Done
- Result / files changed: Renamed GameVault to **Husk** (GameVault was already used by several GitHub projects; legacy GameVault backup folders and settings are still read). Added README, LICENSE (MIT), `.gitignore`, issue/PR templates, CONTRIBUTING, CHANGELOG, CI build and release workflows. Name went through several rounds (Packrat, then Husk, chosen by Ice).
- Follow-ups: none

### R-002 — Get the project onto GitHub
- Date: 2026-12 (backfilled)
- Area: build
- Request (Ice's words): "i linked you to git so do ur shit", then "how to upload to the git", then "step by step"
- Status: Done
- Result / files changed: Claude cannot push to Ice's account, so Ice ran the git commands locally (remote `Ice54/Husk`; an empty placeholder commit on GitHub was force-overwritten with `--force-with-lease`). Repo description and topics were supplied for the About box.
- Follow-ups: none

### R-003 — Replace the old UI with a much better one
- Date: 2026-12 (backfilled)
- Area: frontend
- Request (Ice's words): "lets go ui the ui is shit ... so research and find better ui", then "lets go to a better frontend system for ui"
- Status: Done
- Result / files changed: The old WinForms interface was replaced by an HTML/CSS/JS interface in a WebView2 window (Home, Library, Restore, Activity, Settings, details dialog, progress dock). Dark warm palette with amber accent. Previewed with mock data in a headless browser.
- Follow-ups: needs hands-on testing on real Windows machines

### R-004 — Allow an installer; work directly in D:\Desktop\Husk
- Date: 2026-12 (backfilled)
- Area: build
- Request (Ice's words): "we can break the nothing to install one and create an installer now ... you have folder access to the project folder so make the changes there D:\Desktop\Husk this is where the newest version is stored"
- Status: Done
- Result / files changed: `installer/Husk.iss` (Inno Setup, installs the WebView2 runtime when missing), `installer/build-installer.bat`, CI workflows, `build.bat` that downloads the WebView2 libraries.
- Follow-ups: installer has not been run on a clean machine

### R-005 — Show UI pictures and explain what changed
- Date: 2026-12 (backfilled)
- Area: docs
- Request (Ice's words): "just do this and add it to the folder and then tell me what changed showing pics of the ui"
- Status: Done
- Result / files changed: Screenshots of every page (from mock data) and a written summary.
- Follow-ups: none

### R-006 — Fix lag / "Not Responding", and make the theme apply everywhere
- Date: 2026-12 (backfilled)
- Area: both
- Request (Ice's words): "when opening it lags and goes to not responding while loading everything so make it like other things like nvidia app that does not hang or crash while it sees changes in the games ... secondly this theme and ui isnt on everything its just on the main page"
- Status: Done (needs real-world confirmation)
- Result / files changed: Drive reads, free-space checks, cover-art encoding and backup pre-checks moved off the UI thread; page updates coalesced; UI-stall watchdog logging to `husk.log`; page process auto-reload; dark title bar; in-page confirm/notice dialogs; clip player palette. Other work done outside this chat since then added the startup scan cache, game-folder watchers and low-priority serialized scans.
- Follow-ups: Ice should confirm the hang is gone and say which screen still looked off if any

### R-007 — Re-read the whole folder; confirm context; set up this log
- Date: 2026-12-12
- Area: docs
- Request (Ice's words): "the code has changed a lot read the entire folder again and tell do you understand you will be the main front end dev but i will sometimes use you for backend so request have a text file where every request is added and stays so tell me if u get the context"
- Status: Done
- Result / files changed: Read the folder; created this file; added a "Working agreement" section to `CLAUDE.md`.
- Follow-ups: none

### R-008 — How to add Claude to OpenCode so it can see what is happening there
- Date: 2026-12-12
- Area: build / tooling
- Request (Ice's words): "how to add you to open code like so you can see whats happening there"
- Status: Done (Ice chose both: Claude inside OpenCode, and a shared log so each side sees the other's work; see R-009)
- Result / files changed: Explained both readings: (a) use a Claude model inside OpenCode via `/connect` with an Anthropic API key; (b) this chat cannot watch OpenCode live, but can read the files OpenCode changes in the project folder, so OpenCode agents should log their work here.
- Follow-ups: optionally add an `AGENTS.md` that points OpenCode at `CLAUDE.md` and this log

### R-009 — Code with Claude and OpenCode together, each logging what it did
- Date: 2026-12-12
- Area: docs / process
- Request (Ice's words): "i want to code using both so i want you to see what he did and write what you did so both know what happening"
- Status: Done
- Result / files changed: Created `requests/WORK_LOG.md` (shared, append-only log of what each agent did, with file "locks" for work in progress) and `AGENTS.md` (the rules OpenCode reads). Updated the working agreement in `CLAUDE.md`. Backfilled Claude's earlier work into the work log.
- Follow-ups: Ice should paste the one-line OpenCode kickoff prompt from the chat reply; confirm which areas the OpenCode agent should own

### R-010 — Complete the React and Node.js transfer (the `desktop/` app)
- Date: 2026-12-13
- Area: both (React renderer in `desktop/src/`, Node/Electron services in `desktop/electron/`)
- Request (Ice's words): "ok so ill tell open code this after the limit resets in the meanwhile complete the react and nodejs transfer"
- Status: Done
- Result / files changed: see W-006 (full legacy Library, Clips page, scanning/art, multi-kind backup), W-007 (restore for games, emulators, ROMs and clips) and W-009 (clip playback, multi-track audio, per-track volume controls) in `WORK_LOG.md`
- Follow-ups: completed; subsequent slices tracked under R-011

### R-011 — See what changed, finish what is left of the React/Node port, leave OpenCode a note
- Date: 2026-12-13
- Area: both (`desktop/`)
- Request (Ice's words): "see what changed and finsih what is left and before ur token run out leave a note for open code so it knows wtf happened"
- Status: Done
- Result / files changed: see W-008 (handoff note) and W-010 (OpenCode completion pass: pause/resume/cancel, activity log, settings, clip delete, watchers) in `WORK_LOG.md`
- Follow-ups: remaining real-hardware validation tracked under R-012/W-011 and the roadmap in `HISTORY.md`

### R-012 — Make the desktop build the real build, then delete the C# app
- Date: 2026-12-14
- Area: both (`desktop/`, CI, installer, docs)
- Request (Ice's words): "is it ported like can we delte the c++ build or whatever it was" then "do what you just planned"
- Status: Done
- Plan agreed with Ice: add a Windows installer for the Electron build, switch CI/release to it, add "Restart as administrator", update stale docs, run a real large-ROM backup+restore, then remove `backend/`, `frontend/`, `build.bat` and `installer/` in one commit (old app stays in git history).
- Result: see W-011 in `WORK_LOG.md` (installer at `desktop/release/Husk-Setup.exe`, admin relaunch IPC, real large-ROM restore, legacy C# app removed).

### R-013 — Write a complete history/timeline of the project
- Date: 2026-12-15
- Area: docs
- Request (Ice's words): "ok so can you like write all the logs that what has changed what was needed and everything else in like a complete history / timeline"
- Status: Done
- Result / files changed: added `HISTORY.md` (narrative timeline from GameVault through the C# app, desktop port, installer/CI, and C# removal; architecture decisions; request/work-log index; verification ledger; known gaps/roadmap). Linked it from `README.md`; added a `CHANGELOG.md` entry. See W-012 in `WORK_LOG.md`.
- Follow-ups: keep `HISTORY.md` updated when milestones, verification results, or decisions change.

### R-014 — Fix desktop UX problems and add schedules, notifications, preferences, updates, and custom window chrome
- Date: 2026-12-15
- Area: both (`desktop/electron/`, `desktop/src/`, docs, build scripts)
- Request (Ice's words): "the code has changed a lot ... Migration status ... why this still here if everything is ported ... Desktop app [pill] useless ... file edit view and window bind is also useless ... where are the logs ... settings like preferences ... restart as admin gave no prompt and exited the program ... why is this there [status bar/Administrator] ... make the minimize and other shit integrated in the app so it doesnt feel weird ... 1. monthly back frequency advanced for per game app folder or type frequency, ffmpeg works too, update check, about tab/menu in app ... 2. [title bar style] b ... 3. notification thing minimal showing backup complete/interrupted/new game detected and need to start as admin + why admin ... 4. theme box, one theme for now ... monthly weekly or whatever the user wants with option to keep fresh latest copy; auto backup while app is closed as an option; everything created so another AI can totally change the frontend without backend access (separate)."
- Status: Done
- Result / files changed: see W-013 in `WORK_LOG.md` and `desktop/API.md`. Implemented fresh-build installer pipeline; wired real Activity/Settings pages and removed stale C#/placeholder/pill/menu/status-bar/sidebar-admin chrome; frameless style-B window controls + window IPC; persisted in-app notification center/toasts with backup/restore/new-library/admin-needed/update/schedule events; fixed restart-as-admin to wait for UAC/PowerShell and stay open on cancel/failure; Settings tabs for Preferences (Dark-only theme box, startup page, backup/restore defaults, confirmations, auto update check), Backup schedule (daily/weekly/biweekly/monthly/custom, per-type and per-item overrides, fresh latest copy, optional run-when-closed Windows Task Scheduler), Library & art, System (FFmpeg, update check, admin explanation/restart, data/log folder), and in-app About; frontend/backend boundary docs + contract tests.
- Follow-ups: verify the Windows Task Scheduler task registers on Windows when enabled and test a real UAC restart; packaged UI smoke test and `portable-old-run` cleanup are done (see W-013 addendum).

### R-015 — UI/UX overhaul, version-aware restore + retention, error reports, status cleanup
- Date: 2026-12-15
- Area: both (`desktop/electron/`, `desktop/src/`, docs, tests)
- Request (Ice's words): "go through the app and apply like ui and ux principles… looks polished… each menu should be… intuitive and responsive not confusing"; "adding a report error thing uk sending logs"; "the subtle text bars saying like something scanned and shit dont disappear after a while and persist between menus"; then "build it but like give the user options to change if they want to keep more than 3 latest" and "how slection and options should be provided since we save saves, game and saves across time so there is alot of things that are to be restored and old backups to be delete unless specified".
- Status: Done
- Agreed plan: 5-destination sidebar (Home, Library with Games/Emulators/ROMs/Clips tabs, Backups with Back up/Restore tabs, Activity, Settings); Library Clips is the existing clip browser with editor polish deferred; semantic dark token layer so themes can be swapped later; Segoe UI Variable system font; clean transient scan/status toasts with contextual status in headers and a global active-job indicator; backup versions over time with configurable retention (default keep latest 3, user can change / keep more / keep all / pin versions, old unpinned versions pruned only after a successful backup); restore selection per item/component and per version with save-only presets, version timeline, exact target/conflict/safety preview, clip custom restore + safety copies, structured per-item results; local sanitized error report dialog with copy/save and prefilled GitHub issue.
- Result / files changed: see W-014 in `WORK_LOG.md` — 5-page UI with tokenized dark stylesheet, transient status, job indicator, versioned backup history and user-configurable retention (1–100 / latest-only / keep-all / pin/delete), staged version-aware restore with dry-run plan preview/safety copies/opt-in cleanup, local sanitized error report dialog with save/GitHub issue, new backend services/tests/API docs, docs/logs updated. Verified with 85 tests, typecheck, build, installer, and packaged-app CDP smoke (4-version fixture restore with override + safety, retention settings, error-report preview/save/Escape, responsive layouts). Deep SHA-256 packaged UI run, real long job indicator, GitHub browser open, and real multi-GB retention run remain unverified in packaged UI (see W-014 notes).

### R-016 - Clip editor/player polish + verify remaining R-015 packaged items
- Date: 2026-12-16
- Area: frontend (`desktop/src/`), verification of packaged build
- Request (Ice's words): "ok so implement ig why didnt you do this" (clarified: both the deferred clip editor/player polish and the remaining packaged verification of deep verify, active job indicator, GitHub issue open, and real multi-version retention).
- Status: Done
- Result / files changed: polished the Library > Clips player/editor (accessible fixed-height dialog with focus trap/Escape/focus restore, SVG icons, keyboard shortcuts incl. I/O marks, M mute, frame step, play selection, trim-range timeline with IN/OUT markers, per-track mix, richer metadata, prev/next navigation, inline delete confirmation, last-export feedback with Show in folder / Open file, refreshed file list, responsive styles) and added a backup size fix for Custom-folder games (manifest `gameSize`/save sizes now use copied bytes). Verified in the packaged app: deep SHA-256 verify detects a corrupted byte, active job indicator shows during a real backup and clears after, real multi-version retention (keep 3 prune, pin/unpin, latest protection, Settings modes), and sanitized error report preview/save plus a real prefilled GitHub issue tab opened in Firefox. See W-015 in `WORK_LOG.md` for exact evidence and remaining caveats.

### R-017 - Diagnostics zip bundle + professional GitHub issue report
- Date: 2026-12-17
- Area: both (`desktop/electron/`, `desktop/src/`, tests, docs, GitHub templates)
- Request (Ice's words): "ok so the github issue opens but it doesnt give a zip or a something professional just text dump make log files so it looks professional seconadaly what is left and what is on the todo list" then "so create a plan for test that can test these things" and "create then" (implement the diagnostics bundle + tests).
- Status: Done
- Agreed plan: local diagnostics `.zip` under `%AppData%\Husk\reports\` (`report.md`, sanitized `husk.log`, `diagnostics.json`, `settings-summary.json`, `README.txt`, optional opt-in `screenshot.png`), concise structured GitHub issue body without inline log dump, dialog preview/save/show bundle/open issue flow, updated GitHub issue/PR templates, unit tests for zip writer and redaction, packaged CDP smoke.
- Result / files changed: added a dependency-free ZIP writer (`desktop/electron/services/zip.cjs`) and rebuilt `error-report.cjs`/main IPC/dialog/types/preload/API docs/tests to generate sanitized `husk-diagnostics-YYYYMMDD-HHMMSS.zip` bundles under `%AppData%\Husk\reports\` (report.md, optional sanitized husk.log capped at 1,000 lines / 256 KB, diagnostics.json, safe settings-summary.json, README.txt, optional opt-in screenshot.png; collision suffixes; every entry redacted for paths/usernames/destinations/keys/secrets). The GitHub issue body is now a concise structured template with What happened / Steps to reproduce / Expected / Actual / compact Environment table / Diagnostics attach note and no inline log dump. The dialog previews the issue body, shows bundle chips and log counts, toggles logs/screenshot, copies issue text, saves the zip, exposes Show bundle, and Open GitHub issue auto-saves the zip first then opens the prefilled `Ice54/Husk` issue and reminds the user to drag the zip in. Updated Settings card copy, READMEs, `CHANGELOG.md`, `HISTORY.md`, `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/PULL_REQUEST_TEMPLATE.md`, and tests. Verified with `npm test` (93 passing, including new zip and bundle/redaction/collision tests), `npm run typecheck`, `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; portable and `Husk-Setup.exe` rebuilt), and a packaged-app CDP smoke on `desktop/release/portable/Husk.exe` with a temp profile (accessibility/focus/Escape restore, concise preview without logs/secrets, logs/screenshot toggles, Save + Expand-Archive validation of all entries/PNG/redaction, clipboard copy, Open GitHub issue auto-save + browser launch, zero console errors, cleanup, unchanged real settings hash). Not verified: clicking `Show bundle` in Explorer, visual GitHub issue page/login render, and the manual Windows checklist (clean install/uninstall/upgrade, non-elevated UAC restart, real Task Scheduler run, huge/slow-destination runs, code signing). See W-016 in `WORK_LOG.md`.

### W-016 - opencode - Diagnostics zip bundle + professional GitHub issue report
- When: 2026-12-17
- Agent: opencode
- For request: R-017
- Status: Done (completed as W-016 in `WORK_LOG.md`; duplicate of R-017 above)
- Files touched (lock): `desktop/electron/services/{zip,error-report}.cjs`, `desktop/electron/main.cjs`, `desktop/src/components/error-report-dialog.tsx`, `desktop/src/types/husk.d.ts`, `desktop/src/lib/husk-api.ts`, `desktop/src/app/globals.css`, `desktop/tests/{zip,error-report}.test.cjs`, `desktop/API.md`, `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `CHANGELOG.md`, `HISTORY.md`, `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`
- What changed: in progress.
- Verified how / not verified: pending.

### R-018 - Diagnostics smoke-test hygiene and stray test issue cleanup
- Date: 2026-12-17
- Area: verification/main process test hook, cleanup
- Request (Ice's words): "mb this is the 3 issue report u opened" then "do what you wanted to change" (clean up stray GitHub test issue #1, stop packaged smoke tests from opening real browser tabs, and restore the clipboard after smoke runs).
- Status: Done
- Agreed plan: close GitHub issue #1 as a test report; add a test-only env guard so packed-app smoke runs record the prefilled issue URL instead of calling `shell.openExternal`; make the packaged smoke verify the recorded URL/body and restore the previous clipboard; rebuild and re-run the smoke without opening browser tabs or leaving reports/profile/clipboard residue.
- Result / files changed: closed GitHub issue #1 as an old-format test report; added the `HUSK_SMOKE_OPEN_EXTERNAL_LOG` guard in `desktop/electron/main.cjs` and documented it in `desktop/README.md`; updated the temp smoke script to verify the recorded GitHub URL/title/label/body against the preview and restore the prior clipboard in cleanup; updated CHANGELOG/HISTORY. Verified with `npm test` (93 passing), `npm run typecheck`, `npm run dist:installer`, and the packaged CDP smoke (11 checks, one recorded URL matching preview, no browser launch, clipboard restored empty, zips/profile/temp log cleaned, settings hash unchanged, zero console errors). See W-017 in `WORK_LOG.md`.

### R-019 - Redesign the Clips viewer/editor to match the reference overlay and add a right-side edit dock
- Date: 2026-12-24
- Area: frontend (`desktop/src/`), plus docs/logs
- Request (Ice's words): shared a video-viewer screenshot and asked for the player to follow that format: timeline click should jump straight to the clicked point like NVIDIA overlay (no gliding/speed-up), side arrows move to the next/previous video or photo, clicking the sound icon mutes and right-clicking opens the audio-track volume mixer, an Edit button opens a right-side editing dock (like real video editors), and the whole layout should be resize-friendly/dynamic (best at 1920x1080 at 100% Windows scaling).
- Status: Done
- Agreed plan: rebuild the Clips viewer chrome around the reference layout (top title/metadata bar with X, stage with centre play and side nav arrows, single-row bottom transport dock); instant hard seek on timeline click/drag; speaker click mutes, right-click opens mixer popover (with keyboard equivalent); add a collapsible right-side Edit inspector dock (Trim, Audio, Playback, Export + saved-result feedback) with fluid CSS grid/container-query responsiveness and overlay fallbacks on narrow widths; keep all existing clip edit/export/navigation behaviour and accessibility.
- Result / files changed: redesigned `desktop/src/components/clip-player.tsx` (header + dark stage with centre play and side prev/next arrows + single-row dock with play, pointer-driven hard-jump timeline, time, speaker mute/master volume, Edit, Show in folder, Delete; instant hard seek with pointer capture and rAF playhead updates, no timeline transitions; speaker left click mutes while right-click/Shift+F10/ContextMenu opens an audio mixer popover for master + per-track levels; clamped in-player popovers for mixer and delete confirm; right-side Edit inspector dock with Trim, Audio, Playback speed/frame step, Export trim/Save frame/FFmpeg status/saved-result card and shortcuts; same header/stage/arrows for images with Show in folder/Delete only; nested Escape order mixer/delete popover -> inspector -> player; focus restores to Edit when closing the inspector and Cancel is focused in delete confirm). Updated `desktop/src/app/globals.css` with the new viewer/dock/inspector/popover styles and container-query breakpoints (compact <=1400px, drawer inspector + icon-only Edit + hidden inline master slider <=1099px, two-row dock/condensed header <=840px, compact heights <=600px, full-window viewer <=720px viewport, 1760x1000 target at 1920x1080). Extended `desktop/src/lib/use-dialog.ts` compatibly with an optional `onEscape` callback so nested popovers can consume Escape before closing the player. No backend/IPC changes. Verified with `npm test` (93 passing), `npm run typecheck`, `npm run build`, `npm run dist:installer`, and a 103-check packaged CDP smoke (timeline click/drag hard seek + playback continuation, speaker mute + mixer sliders/FFmpeg notice/position, Edit inspector sections/trim/speed/frame-step/nested Escape, mixed video/photo arrow navigation and image mode, delete confirm focus/Cancel, responsive matrix 1920x1080/1536x864@125%/1366x768/1280x720@150%/1024x700/800x600/640x480 with no overflow/clipping, zero console errors/exceptions, real settings hash unchanged). See W-018 in `WORK_LOG.md`.

### R-020 - Clip viewer must not be crossed by window controls or overflow the window at any size
- Date: 2026-12-25
- Area: frontend (`desktop/src/`), plus docs/logs
- Request (Ice's words): "this outline the cross and anything is out of it" then "i mean the close minimize buttons and other elements cross over the boundary" and "do recommended but make sure at any scale of window the elements dont go fucking crazy and go out the window itself".
- Status: Done
- Agreed plan: make the clip viewer the topmost full-window overlay while open (above the custom title bar, notifications panel, and toast stack) and hide the app title bar/notifications/toasts while it is mounted so their controls and drag region cannot draw over or steal clicks from the viewer; lock background scrolling/scrollbar while open; replace viewport-width sizing with parent-relative bounds so the viewer frame can never exceed the window; make stage/header/dock/inspector/popovers shrink safely for very small or extreme-aspect windows and high display scaling; verify with an expanded extreme-size/DPR packaged smoke and screenshots.
- Result / files changed: `desktop/src/components/clip-player.tsx` now adds `clip-viewer-open` to `document.body` in a mount `useLayoutEffect` (before paint, so the title bar never flashes over the viewer) and removes it on unmount, and its popover clamping no longer enforces minimum sizes larger than the player box. `desktop/src/app/globals.css` locks background scrolling and hides `.titlebar`, `.notifications-panel` and `.toast-stack` under `body.clip-viewer-open`; raises `#veil.clip-veil` to z-index 120 (above titlebar 80, notifications 90, toast stack 100), clips its overflow and contains overscroll; replaces the player's `calc(100vw - 32px)`/`calc(100vh - 32px)` sizing with parent-relative `min(1760px, 100%)`/`min(1000px, 100%)` plus max-width/max-height/min constraints; adds `overflow: hidden` and `min-width: 0` to `.clip-player-main`; makes the stage min-height fluid (`min(140px, 30cqh)` and `min(120px, 30cqh)`); uses `width/height: 100%` instead of `100vw/100vh` in the full-window ≤720px mode; and adds compact container-query rules for ≤460px height, ≤420px width and ≤240px height (smaller header/icon/close/dock buttons/edit toggle/centre play/arrows, hidden edit label, single-column inspector grids/trim/export actions and narrower inspector/popover padding, and a shrink-to-zero stage on very short windows). No backend or IPC changes. Verified with `npm test` (93 passing), `npm run typecheck`, `npm run build`, `npm run dist:installer`, and a 298-check packaged CDP smoke over 20 sizes/DPRs including 3840×2160, 1920×1080 at 100/125/150/200% DPR, 1280×693, the 980×640 minimum window, 800×600, 640×480, 480×360, 360×640, 1280×360, 360×240 and 300×300 (chrome hidden/hit-tested, viewer above all chrome, no page scrollbars, player/header/stage/dock/controls/inspector/mixer/delete popovers inside the player and viewport, no horizontal overflow, stage usable, real settings hash unchanged, zero console errors/exceptions); screenshots reviewed. See W-019 in `WORK_LOG.md`.

### R-021 - Replace remaining browser confirm dialogs in Restore with in-app dialogs + stale log cleanup
- Date: 2026-12-28
- Area: frontend (`desktop/src/`), plus docs/logs cleanup
- Request (Ice's words): "do it then" (after the summary of remaining work: replace the last 3 `window.confirm` calls in `restore-view.tsx` with accessible in-app dialogs, and clean up stale log entries).
- Status: Done
- Agreed plan: add a reusable accessible in-app confirmation dialog (dialog role, focus trap/Escape/backdrop cancel with Cancel focused first, danger styling for destructive deletes) and replace the three `window.confirm` prompts in `restore-view.tsx` (delete saved version, start restore, retry failed components); note the stale `W-008` In-progress entry in `WORK_LOG.md` and the stray `W-016` entry in `REQUEST_LOG.md` without deleting history; verify with typecheck, tests, build, installer, and a packaged smoke.
- Result / files changed: added `desktop/src/components/confirm-dialog.tsx`, a shared `ConfirmDialog` (`role="alertdialog"`, `aria-modal`, labelled title/description, existing `.dialog-veil`/`.dialog` styling) that uses `useDialog` for focus trapping, Escape/backdrop cancel and focus restore, with Cancel rendered first so it receives focus by default and an optional danger style for destructive confirmations. `desktop/src/components/restore-view.tsx` now uses a promise-based `askConfirm` helper and renders `ConfirmDialog` for all three former `window.confirm` prompts: deleting an older saved version (always confirms, danger button "Delete version"), starting a restore (when `confirmRestore` is on; title "Start restore?", danger styling when existing targets will be replaced) and retrying failed components (when `confirmRestore` is on). No `window.confirm` calls remain in `desktop/src/`. `desktop/src/app/globals.css` adds the 480px confirm dialog width, wrapping message text and right-aligned actions. Stale logs: the stray `W-016` block in `REQUEST_LOG.md` now has `Status: Done` (completed as W-016 in `WORK_LOG.md`; duplicate of R-017) without deleting it, and W-020 below records that W-008's file lock is released because its slice was completed in W-009/W-010. No backend or IPC changes. Verified with `npm test` (93 passing), `npm run typecheck`, `npm run dist:installer` (fresh Next.js build + Inno Setup 7.1.1; portable + `Husk-Setup.exe` rebuilt 2026-12-28), and a 32/32-check packaged CDP smoke (`smoke-r021-confirm.mjs` in temp) on `desktop/release/portable/Husk.exe` with an isolated temp profile and two-version `Versioned Game` fixture (alertdialog semantics/labels, Cancel focused by default, Escape/backdrop/Cancel cancels without changing versions or local files and restores focus, confirm deletes the older version, confirm starts a real restore and restores files, failed restore produces Retry button, retry confirm cancels/re-runs restore, `window.confirm` spy saw 0 calls, zero console errors/exceptions, real settings SHA-256 unchanged, temp fixture/profile/destination and smoke safety copies cleaned). See W-020 in `WORK_LOG.md`.

### R-022 - Professional GitHub repository cleanup and v0.3.0 release
- Date: 2026-12-28
- Area: docs, .github/, repository presentation, release
- Request (Ice's words): "clean up this to look professional" (about https://github.com/Ice54/Husk), then "do it" to the proposed cleanup plan.
- Status: Done
- Agreed plan: rewrite README and CONTRIBUTING for the current Electron/Next.js app, add real app screenshots from an isolated sample fixture, clean up issue/PR templates and add SECURITY.md, tidy AGENTS.md/CLAUDE.md, update GitHub description/topics and disable unused Wiki/Projects, delete the stale test issue #1, publish tag/release v0.3.0 with installer and portable zip, then verify and push.
- Result / files changed: see W-021 in `WORK_LOG.md`. Commit `c43c891` (docs/assets, README/CONTRIBUTING/SECURITY/AGENTS/CLAUDE, .github templates/workflows) pushed to `main`; repo metadata/topics updated, Wiki/Projects disabled, private vulnerability reporting enabled, test issue #1 deleted; tag `v0.3.0` pushed and GitHub release published with `Husk-Setup.exe`, `Husk-portable.zip`, and `SHA256SUMS.txt`; CI and Release workflows both passed. Follow-up: upload `docs/assets/social-preview.png` manually in GitHub repository settings (no API); clean-machine installer validation remains open.

### R-023 - Low-visual-impact UX, mouse-interaction, and renderer-performance enhancements
- Date: 2026-12-28
- Area: frontend (`desktop/src/`), plus docs/logs
- Request (Ice's words): "ok go do it but do have a log of whatever you did so claude doesnt halucinate" (approving the proposed low-visual-impact UX, mouse-feedback, accessibility, and performance plan for `desktop/src/`).
- Status: Done
- Agreed plan: keep the current dark UI/layout unchanged (no theming changes, palette/layout redesigns, new modal flows, mobile gestures, or blocking tours); OpenCode may edit `desktop/src/` for this request with no backend/IPC changes. Implement forgiving ~32-40 px hit areas (44-48 px coarse pointer) without enlarging visuals where possible; fix nested interactive cover cards with full-card Details/selection buttons and accessible names; add visible `:focus-visible` rings (no mouse-click focus rings); lift `--dim` to ~`#8a8e82` (>=4.5:1) and raise meaningful metadata text to a 12 px floor (10-11 px only for uppercase eyebrows/section labels); subtle `:active` press feedback (disabled under reduced motion), scoped `.sv.act:hover`, hover/cursor on `.ghead`/`.retention-option`, icon-button labels, ignore right-click for card actions, lock background scrolling under dialogs; add titlebar double-click maximize only if existing IPC supports it; real roving tabs (Left/Right/Home/End, `aria-controls`/`tabpanel`) for Library/Backups/Settings; scroll content to top + update `document.title` + focus/announce page heading on navigation; guarded `Ctrl+F`/`Esc`/`Ctrl+1..5` shortcuts; Library selected-in-view vs total-selected count, Clear shown/result count, search clear button + Escape, Add folder empty-state actions, pluralization, and disabled Back up explanation; inline auto-save status in Settings (saving/saved/error near control) while keeping explicit-save retention/schedule behavior and clarifying retention applies after next successful backup, leaving Appearance visually untouched; contextual next-step hero copy and compact 3-step setup hint on Home until first backup; compact Restore selection summary/jump bar; renderer performance: stop root re-renders on every `log` event, memoize selections/counts/unread, clean timers, avoid `setSettings` on `lastPage` update, lazy-load cover art via IntersectionObserver with bounded cache invalidated on Clear art cache, memoize `CoverArt`/`CoverGrid`, `useDeferredValue` search, `content-visibility: auto` group sections, and clip-viewer pointer/cleanup audit. Verify with tests/typecheck/build/installer and a packaged CDP smoke using an isolated temp profile/fixture (sizes 1920x1080, 1280x720, 980x640 min, 100/150/200% DPR, reduced motion, keyboard/mouse/hit-area/focus/lazy-art/cache/long-task checks, screenshots), confirm real settings hash unchanged, zero console errors, no Husk processes, and temp cleanup.
- Result / files changed: Done in W-022 (`WORK_LOG.md`) - renderer-only changes in `desktop/src/` plus `CHANGELOG.md` and `HISTORY.md`; no backend/electron/IPC changes. Verified with `npm test` (93 passing), `npm run typecheck`, `npm run dist:installer`, a 201-check packaged CDP smoke on a disposable fixture/profile (201/201 passed, 0 console errors/exceptions, 26 screenshots), an isolated `art-cache` behavior test, and a final targeted packaged probe; real `%AppData%\Roaming\Husk\settings.json` SHA-256 and 300-file art cache unchanged, no Husk processes, all temp artifacts removed.

### R-024 - PowerTools suite parity: themes, all-tools installer, update checks, cleanup
- Date: 2026-12-31
- Area: both (`desktop/electron/`, `desktop/src/`, installer/build, docs) plus companion `Ice54/PowerTools` repo
- Request (Ice's words): "fix all typos errors and such and give hush a selectable theme so that if downloaded with an alltools installer from powertools it will like open with that theme" then "check for parity and features that are missing in hush and powertools and make them like seem like their from the same suite cull and folio dont have in app updates so add that and polish this all"
- Status: Done
- Agreed plan: add selectable Husk themes (Husk Amber default, PowerTools Obsidian, PowerTools Alabaster) persisted in settings; define a shared suite theme file written by a new PowerTools all-tools installer and read by Husk/Folio/Cull on first run (existing saved user choices still win); add in-app GitHub update checks to Folio and Cull; clean up typos, stale metadata, dead tracked files, download/README/portal inconsistencies, and align suite presentation/links; verify with tests/typecheck/builds, packaged smokes where feasible, and packaging/installer checks.
- Result / files changed: Done in W-023 (`WORK_LOG.md`). Husk: `desktop/electron/services/{suite-theme.cjs (new),settings.cjs}`, `desktop/electron/main.cjs` (preference sanitization + window icon), `desktop/scripts/{package-win.cjs (resedit icon/metadata),dist-installer.cjs (Inno Setup 7 + SignTool hook)}`, `desktop/installer/Husk.iss` (metadata/icon/signing), `desktop/electron/assets/{icon.ico,icon.png,icon.svg}`, `desktop/src/app/globals.css` (obsidian/alabaster tokens; clip viewer stays dark), `desktop/src/app/page.tsx`, `desktop/src/components/settings-view.tsx` (Appearance theme selector + inline status), `desktop/src/types/husk.d.ts`, `desktop/tests/settings.test.cjs` (suite seeding/follow/override/invalid tests), `.github/workflows/release.yml` optional Authenticode step, `desktop/package.json` (`resedit`), `desktop/API.md`, `README.md`, `CHANGELOG.md`, `HISTORY.md`. PowerTools: new `installer/{PowerToolsSuite.iss,build-alltools.cjs,README.md,PowerTools.ico,PowerTools.svg}` and `.github/workflows/release-alltools.yml`; `suite-theme.cjs`/`updates.cjs` + main/preload IPC in `pdf-studio/desktop` and `clean-sweep/desktop`; web theme seeding + About & Updates UI in `pdf-studio/web/src/{App.tsx,lib/pdfUtils.ts}` and `clean-sweep/web/src/{App.tsx,types.ts,components/SettingsView.tsx}`; matte icon assets + metadata + electron-builder icon config; `tests/suite.test.cjs`; portal/docs/README/CHANGELOG/CONTRIBUTING/SECURITY cleanup (removed `delete this` and unused `public/assets/aistudio/*`).
- Follow-ups: all installers are still unsigned; actual SmartScreen warning removal needs a real code-signing certificate/Trusted Signing identity and reputation (hooks/secrets steps are prepared). Signed-installer run skipped per owner request. Live update-available UI flow verified 2027-01-01 on packaged copies with downgraded embedded versions (Folio 1.0.0 → 1.1.0, Cull 0.9.0 → 1.0.0), and DPI/viewport + native min-size checks passed; physical multi-monitor DPI changes remain hardware-only. Obsidian/Alabaster screenshots were reviewed visually. Companion PowerTools changes were committed and pushed (`3cce08e`).


### R-025 - Cull uninstall/delete is broken on Windows
- Date: 2027-01-01
- Area: companion `Ice54/PowerTools` (`clean-sweep/desktop/`, `clean-sweep/web/`, tests/builds)
- Request (Ice's words): "ok i tried deleteing with cull it cant do shit"
- Status: Done
- Agreed plan: diagnose why Cull uninstall/delete fails on Windows; fix Windows uninstall command execution (quoted paths, MSI /X + silent args, exit-code/error reporting), force-remove path handling, and misleading UI cleanup/skip/error states; add regression tests with disposable fixtures; rebuild and smoke-test Cull artifacts.
- Result / files changed: Done in W-024 (`WORK_LOG.md`). PowerTools `clean-sweep/desktop/{win-uninstall.cjs (new),main.js,package.json}`, `clean-sweep/web/src/{App.tsx,components/BatchWizard.tsx,types.ts}`, `tests/cull-uninstall.test.cjs` (new), root `package.json`, `CHANGELOG.md`.
- Follow-ups: all installers remain unsigned per owner request; UAC elevation retry was covered by command/error logic tests but not interactively approved in automation.

### R-026 - Folio batch conversion only converts one PowerPoint to PDF
- Date: 2027-01-01
- Area: companion `Ice54/PowerTools` (`pdf-studio/desktop/`, `pdf-studio/web/`)
- Request (Ice's words): "also folio for fucks sake does like one powerpoint to pdf not like multiple why tf is that like that"
- Status: Done
- Agreed plan: inspect Folio PowerPoint-to-PDF conversion path to find why multi-file selections only convert one, fix batching/queueing and IPC/CLI argument handling, add regression coverage with disposable fixtures, rebuild and smoke-test Folio.
- Result / files changed: Done in W-025 (`WORK_LOG.md`). PowerTools `pdf-studio/web/src/tools/PptxToPdfTool.tsx`, `pdf-studio/web/src/data/toolCatalog.ts`, `pdf-studio/README.md`, `CHANGELOG.md`; rebuilt Folio installer/portable + all-tools suite installer.
- Follow-ups: conversion still runs locally in the renderer; no extra follow-ups needed.
