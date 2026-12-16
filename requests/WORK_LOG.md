# Husk work log (shared by every agent)

This is how the agents working on Husk (Claude in the chat app, OpenCode, anything else) know what the others did. It is **append-only**: add entries at the bottom, never delete or rewrite old ones. You may only edit the `Status` line of your own entry.

Companion files: `REQUEST_LOG.md` (what the owner asked for) and `FRONTEND_BACKEND.md` (frontend needs from the backend).

## Rules

1. **Before you start:** read the last ~10 entries below. If an entry is `In progress` and lists files you were about to change, do not touch those files. Pick other work or ask the owner.
2. **When you start a task** that touches more than a trivial amount: add an entry with Status `In progress` and the files you expect to change. That is your lock.
3. **When you finish:** set the entry to `Done` (or `Blocked` / `Handoff`) and fill in what changed, what you did *not* verify, and anything the next agent must know.
4. **Be honest about verification.** Say "compiled", "ran on Windows", "previewed with mock data" or "not run". The next agent relies on this.
5. **Contract changes** (bridge commands or events between `frontend/` and `backend/`) must be written out in the entry with the JSON shape, and mirrored in `FRONTEND_BACKEND.md` if the other side has to act.
6. Keep secrets, tokens and private paths out of this file.

Default ownership (the owner can change this): Claude = `frontend/` and `desktop/src/`; the OpenCode agent = `backend/` and `desktop/electron/`. Touching the other side's area is allowed when the owner asks, but log it clearly.

## Entry template

```md
### W-### — <agent> — Short title
- When: YYYY-MM-DD HH:MM (local)
- Agent: claude-chat | opencode | other
- For request: R-### / FE-###
- Status: In progress | Done | Blocked | Handoff
- Files touched:
- What changed:
- Heads-up for the other agent:
- Verified how / not verified:
```

---

## Log

### W-001 — claude-chat — Rename, GitHub setup, CI and docs (backfilled)
- When: 2026-12 (earlier in the project; exact times not recorded)
- Agent: claude-chat
- For request: R-001, R-002
- Status: Done
- Files touched: README, LICENSE, CONTRIBUTING, CHANGELOG, `.gitignore`, `.github/*`, rename GameVault to Husk across the C# source
- What changed: Project renamed to Husk with legacy GameVault backup folders and `%AppData%\GameVault` still recognised. GitHub templates and CI added.
- Heads-up for the other agent: none
- Verified how / not verified: compiled with Mono in a sandbox; CI run result was not seen by Claude

### W-002 — claude-chat — HTML interface in a WebView2 window (backfilled)
- When: 2026-12 (earlier in the project)
- Agent: claude-chat
- For request: R-003, R-004, R-005
- Status: Done
- Files touched: interface (now `frontend/index.html`, `ui.css`, `ui.js`), `backend/MainForm.cs` (rewritten as a thin JSON bridge), `build.bat`, `installer/*`, workflows
- What changed: Old WinForms UI replaced by Home / Library / Restore / Activity / Settings pages, details dialog, progress dock. JSON bridge: page sends `{cmd}`, C# sends `{evt}`; covers served from `https://husk.app/art/...`.
- Heads-up for the other agent: the bridge command list is in `HandleCmd()` in `backend/MainForm.cs`
- Verified how / not verified: C# compiled with Mono; UI previewed in a headless browser with mock data; the real WebView2 window was run by the owner

### W-003 — claude-chat — Responsiveness fixes and in-page dialogs (backfilled)
- When: 2026-12 (after the first real run)
- Agent: claude-chat
- For request: R-006
- Status: Done
- Files touched: `backend/MainForm.cs`, `backend/Jobs.cs`, `backend/Ui.cs` (palette), interface files
- What changed: Drive info, destination free-space checks, cover encoding and backup pre-checks moved off the UI thread; coalesced page updates; UI-stall watchdog that logs to `husk.log`; WebView2 page auto-reload; dark title bar; `confirm` event / `confirmResult` command replace Windows message boxes.
- Heads-up for the other agent: do not put disk, network or drive calls on the UI thread; use a background thread and `Send(...)`
- Verified how / not verified: compiled with Mono; behaviour on the owner's machine not confirmed

### W-004 — unknown (not Claude) — Startup scan cache, integrity verify, folder watchers, scan queue, clip player rewrite, Electron/Next.js port
- When: 2026-12 (between the owner's runs; seen by Claude on 2026-12-12)
- Agent: other (the owner, OpenCode or another tool; author not recorded)
- For request: not recorded
- Status: Done (as found)
- Files touched: `backend/ScanCache.cs`, `backend/Integrity.cs`, `backend/MainForm.cs`, `backend/Clips.cs`, `backend/ClipBrowser.cs`, `frontend/*`, `desktop/*`, `requests/FRONTEND_BACKEND.md`, folder reshuffle into `backend/`, `frontend/`, `desktop/`
- What changed: Seen on reading the folder: scan results cached for instant startup, a `verify` command and Restore "Verify selected" button, scan generations to ignore stale results, an Electron + Next.js app under `desktop/` (docs say backup/restore are not ported yet, but its types already define `startBackup`/`cancelBackup`).
- Heads-up for the other agent: Claude did not write or test these; if you are the author, please add your own entry describing them
- Verified how / not verified: unknown

### W-005 — claude-chat — Shared work log, AGENTS.md, request log
- When: 2026-12-12
- Agent: claude-chat
- For request: R-007, R-008, R-009
- Status: Done
- Files touched: `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md` (this file), `AGENTS.md`, `CLAUDE.md`
- What changed: Added the request log, this work log and the rules agents follow.
- Heads-up for the other agent: read `AGENTS.md` first, then the last entries here
- Verified how / not verified: documentation only

### W-006 — opencode — Full legacy Library port, art, emulator/ROM/clip scanners and multi-kind backup
- When: 2026-12-13 19:12
- Agent: opencode
- For request: R-010
- Status: Done (this slice)
- Files touched: `desktop/electron/services/{emulators,roms,clips,art,backup,integrity,paths}.cjs`, `desktop/electron/services/{scanner,scan-cache}.cjs`, `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/src/app/page.tsx`, `desktop/src/app/globals.css`, `desktop/src/components/{library-view,clips-view,cover-grid,details-modal,backup-picker,app-sidebar}.tsx`, `desktop/src/lib/{library,husk-api}.ts`, `desktop/src/types/husk.d.ts`, `desktop/tests/{library,library-backup,backup}.test.cjs`, `README.md`, `desktop/README.md`
- What changed: Ported the classic Library to the React renderer: Games / Emulators / ROMs cover grid with provider, console and franchise grouping, search, select-all-shown/clear, rescan, add-folder, 168px covers with legacy aspect and check overlay, badge/initial placeholder, and a details modal with per-save/component checkboxes and "Add to backup". Clips were removed from the Library tabs and became a separate nav page (grouped clip cards, thumbnails, file-list modal, open/reveal, search, rescan, add folder). Node now scans emulators (definitions and AppData/Documents data dirs copied from `backend/Emulators.cs`), ROMs (system/extension/hint tables, cue/zip/iso handling, saves, franchises) and clips (NVIDIA, Game Bar, manual roots, sidecar audio). Cover art service ports the legacy HTTP lookup (Steam CDN + store search, SteamGridDB with `gridKey`, libretro boxart) and adds Electron file icons/video thumbnails, cached under `%AppData%\Husk\art` with a 3-day negative cache. The backup writer emits the legacy `Husk\PC Games|Emulators|ROMs|Clips` layout with `Emulators\<Emulator>\program|dataN`, `ROMs\<Console>\<Franchise>`, `Clips\<Game>\files`, manifests, `_about.txt`, `_catalog.txt` and compressed integrity inventories; `HuskBackupRequest` accepts `games`, `emulators`, `roms` and `clips`. Scan cache version 2 / scanner version 3 stores all four kinds.
- Heads-up for the other agent: restore is still C#-only; clip playback/editing and FFmpeg consent/download are still C#-only; pause/cancel is not wired into the Node backup writer; `gridKey` is stored by Node but not exposed in Settings. The IPC contract additions are `husk:library:scan` returning `{games, emulators, roms, clips, notes, watchPaths, steamRoot, cached, scannedAt}`, plus `husk:art:get`, `husk:clips:files`, `husk:folder:choose`, `husk:folders:add`, `husk:folders:remove`, `husk:path:size`, `husk:path:reveal`; `startBackup` now takes optional `emulators` / `roms` / `clips` arrays alongside `games`.
- Verified how / not verified: `npm test` (33 passing), `npm run typecheck`, `npm run build`, `npm run dist:portable` and a DevTools-protocol smoke test of the packaged app against the real machine (60 games in 6 provider groups, 6 emulators, 0 ROMs, 26 clip folders, zero renderer exceptions, art fetched as data URLs, detail modal opens/closes, save checkbox toggles, group select/clear, selection carried into Backup). Emulator/ROM/clip backup is covered by disposable-folder unit tests only; no packaged end-to-end backup with those kinds has been run yet. ROM scanning is untested against real ROM files because this machine has none.

### W-007 �?" opencode �?" Restore for games, emulators, ROMs and clips
- When: 2026-12-13 19:32
- Agent: opencode
- For request: R-010
- Status: Done (this slice)
- Files touched: `desktop/electron/services/restore.cjs` (new), `desktop/electron/services/{backup,backup-service,scanner}.cjs`, `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/src/app/{page.tsx,globals.css}`, `desktop/src/lib/husk-api.ts`, `desktop/src/types/husk.d.ts`, `desktop/tests/restore.test.cjs` (new), `README.md`, `desktop/README.md`
- What changed: Ported `RunRestore` / `RestoreGame` / `RestoreSaves` / `RestoreEmulator` / `RestoreRoms` from `backend/Jobs.cs`. Restore reads Husk and legacy GameVault manifests (UTF-8 BOM tolerated) and supports original or custom destinations: Steam games go to `<chosen>\steamapps\common\<folder>` with the `appmanifest_*.acf` copied, Epic games rewrite the manifest in `%ProgramData%\Epic\EpicGamesLauncher\Data\Manifests`, other games go to `<chosen>\<folder>`. Emulator program folders may go to the custom folder while settings/saves/firmware always return to their original path. ROMs restore to their recorded original path, or to `Documents\Husk ROMs\<System>` when the original drive is missing; custom restores use `<chosen>\<System>\<Franchise>`. Clips restore their `files` folder back to the recorded original folder. Saves/settings that already exist can be copied to `Documents\Husk Restore Safety\<timestamp>\<name>\<index>` first. Manifest paths are resolved inside the backup folder only, and restoring into the backup folder itself is refused. Cancellation and progress/log events are wired through the job. The Restore page now has original/custom target radios, folder picker, game/data and safety toggles, a progress meter with Cancel, and a result panel with launcher-specific guidance; the old "restore is not ported" copy is gone.
- Heads-up for the other agent: IPC additions are `husk:backups:detail` (`directory: string` -> backup detail object with `name`, `kind`, `provider`, `hasGame`, `gameSize`, `installPath`, `installFolder`, `steamAppsDir`, `steamRoot`, `launcherFile`, `saves[]`, `files[]`) and `husk:restore:start` (`{ directories, custom, customDir, includePrimary, includeData, safety }` -> `{ ok, problems, cancelled, notes, restoredBytes, restoredFiles, safetyRoot }`), plus `husk:restore:cancel` and the `restore-progress` / `restore-log` events. `startRestore` rejects a backup request while a backup/restore is already running. Clipboard safety copies are skipped for clips (same as C# `RestoreSaves(e, false, ...)`). Restore is not resumable and does not use low-priority I/O yet; pause is not exposed. Keep `readBackupDetail` manifest field names in sync with `Core.cs` `BackupEntry.Load`.
- Verified how / not verified: `npm test` (41 passing), `npm run typecheck`, `npm run build`, and `npm run dist:portable` pass. Disposable-folder tests cover all four kinds, Steam layout/manifest, Steam save-path remapping, case-insensitive Epic manifest rewriting, safety copies, ROM drive fallback, BOM manifests, and path escape rejection. The packaged app was smoke-tested through the DevTools protocol on the real machine: the Restore page found a synthetic backup, selection enabled the buttons, the toggles rendered, and clicking "Restore selected" restored files to the recorded original path with a result panel and no renderer exceptions; a direct IPC restore into a custom folder also succeeded. No large real-game restore or real emulator/ROM/clip restore from the owner's backups has been run yet.

### W-008 — claude-chat — Pause/resume, Activity log, Settings page, drive hot-plug (React + Node)
- When: 2026-12-13 (started after W-007)
- Agent: claude-chat
- For request: R-011
- Status: In progress
- Files touched (lock; do not edit these until this entry says Done): `desktop/electron/services/job-control.cjs` (new), `desktop/electron/services/app-log.cjs` (new), `desktop/electron/services/{backup,restore}.cjs` (checkpoint calls only), `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/src/app/page.tsx`, `desktop/src/app/globals.css`, `desktop/src/components/{activity-view,settings-view}.tsx` (new), `desktop/src/lib/husk-api.ts`, `desktop/src/types/husk.d.ts`, `desktop/tests/job-control.test.cjs` (new)
- What changed: (filled in when finished)
- Still to do after this slice (for OpenCode): NOTE — while working, Claude saw that `desktop/electron/main.cjs` already requires `services/media.cjs` and `services/ffmpeg.cjs` (IPC `husk:clips:audio`, `husk:ffmpeg:status`, `husk:ffmpeg:download`, `husk:clips:export`) and those files exist, but no work-log entry covers them and Claude did not write them. Whoever did (OpenCode?) must add its own entry. Remaining after this slice: confirm what is left of the clip player (playback/trim/frame-grab UI in React); `Home` page rework to match the C# hero/status design; folder watchers for new games; real end-to-end test of emulator/ROM/clip backup and restore on owner data; installer for the Node target.
- Heads-up for the other agent: if this entry still says In progress, Claude ran out of tokens mid-slice. Check which of the files above exist and compile (`npm run typecheck`, `npm test`) before building on them; anything half-written is listed under "What changed" or not listed at all.
- Verified how / not verified: (filled in when finished)

### W-009 — opencode — Clip playback, multi-track audio mix, per-track volume controls
- When: 2026-12-14 19:10
- Agent: opencode
- For request: R-010
- Status: Done (this slice)
- Files touched: `desktop/electron/services/{media,ffmpeg}.cjs` (new), `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/src/components/{clip-player,clips-view}.tsx`, `desktop/src/lib/husk-api.ts`, `desktop/src/types/husk.d.ts`, `desktop/src/app/globals.css`, `desktop/tests/{media,ffmpeg}.test.cjs` (new), `CHANGELOG.md`
- What changed: Fixed desktop clip playback/mixing for recordings with multiple audio streams (e.g. NVIDIA/ShadowPlay game+mic). Added a local privileged `husk-media://local/<encoded-path>` protocol with byte-range support and an allowlist (only clip files returned by `husk:clips:files` are served). Added ffmpeg service that probes/extracts embedded audio tracks into cached local m4a files and can mix tracks for trim export; per-track volume sliders (option, "Per-track audio levels") + master volume/mute in the clip player. Also added ffmpeg status/download (gyan.dev essentials, on demand), trim export (MP4 copy, applies selected track volumes) and frame save (PNG). Originals are not modified.
- Heads-up for the other agent: New IPC: `husk:clips:audio` (`{video,sidecars}` -> `{ok,ffmpeg,trackCount,tracks:[{url,label,kind,index}],error}`), `husk:ffmpeg:status`, `husk:ffmpeg:download`, `husk:clips:export` (`{video,sidecars,mode:'trim'|'frame',start,end,position,precise,volumes}` -> `{ok,cancelled,path,output}`). Media URLs must be built as `husk-media://local/<encodeURIComponent(resolvedPath)>`. I did NOT touch the W-008 in-progress slice (`job-control.cjs`/`app-log.cjs`/backup-restore checkpoint wiring/activity+settings UI); those uncommitted files are left as-is.
- Verified how / not verified: `npm test` (45 passing, includes media/ffmpeg tests), `npm run typecheck`, `npm run build`, `npm run dist:portable` pass. Packaged-app CDP smoke: real clip played (readyState advanced, range request 206), 2-track clip showed per-track sliders and 2 synced audio elements playing, frame save produced PNG (temp file removed). Not verified: full legacy clip-editor/delete parity, all codecs, long real backup/restore runs.


### W-010 — opencode — Desktop port completion pass (pause/resume, settings, activity, clip delete)
- When: 2026-12-14 20:20
- Agent: opencode
- For request: R-011
- Status: Done (code-complete slice; not real-hardware restore-validated)
- Files touched: `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/src/app/page.tsx`, `desktop/src/components/{activity-view,settings-view,clip-player,clips-view}.tsx`, `desktop/src/lib/husk-api.ts`, `desktop/src/types/husk.d.ts`, `desktop/electron/services/app-log.cjs` (new), `desktop/electron/services/job-control.cjs` (new), `desktop/tests/job-control.test.cjs` (new), `requests/REQUEST_LOG.md`
- What changed: Finished the W-008 in-progress desktop slice by wiring shared job control into backup/restore IPC (pause/resume/cancel + checkpointed services) and exposing it in the UI. Added Activity view backed by a local app log (`%AppData%/Husk/logs/husk.log`) with refresh/clear/open. Added Settings view for SteamGridDB key save/clear, cached-art clear, library folder add/remove, and open-data-folder. Added clip delete (clip file + sidecar .json/.txt) from clip player with confirmation; delete is blocked while backup/restore runs and paths are constrained to the selected clip folder. Main now logs job start/progress/cancel/pause state to the activity log.
- IPC added: `husk:backup:pause`, `husk:restore:pause`, `husk:log:get`, `husk:log:clear`, `husk:settings:saveKey`, `husk:settings:clearArt`, `husk:settings:openData`, `husk:clips:delete` (`{folder,file}`).
- Still to do for “full port” / real confidence: real end-to-end backup+restore validation on owner data (large game, emulator, ROM, clip folder), Home-page visual parity pass vs C# if desired, folder watchers for new games, desktop installer/release flow/signing decisions for Node target, and then switching default build/release away from C# fallback.
- Verified how / not verified: `npm test` 47 passing (includes job-control test), `npm run typecheck` pass, `npm run build` pass. Not run: packaged smoke for this exact slice, real backup/restore on owner libraries, no ROM files on this machine for ROM restore test.

### W-011 — opencode — Desktop installer, CI/release switch, admin relaunch, remove the C# app
- When: 2026-12-14 (started); 2026-12-15 (installer + admin relaunch + real large-ROM restore; C# removal done)
- Agent: opencode
- For request: R-012
- Status: Done (Phase 1 installer/CI/admin/ROM validation done; Phase 2 legacy C# removal done)
- Files touched (lock; do not edit these until this entry says Done): `desktop/installer/Husk.iss` (new), `desktop/scripts/dist-installer.cjs` (new), `desktop/scripts/package-win.cjs`, `desktop/package.json`, `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/electron/services/windows-admin.cjs` (new), `desktop/src/types/husk.d.ts`, `desktop/src/lib/husk-api.ts`, `desktop/src/app/page.tsx`, `desktop/src/app/globals.css`, `desktop/src/components/app-sidebar.tsx`, `desktop/tests/windows-admin.test.cjs` (new), `.github/workflows/build.yml`, `.github/workflows/release.yml`, `README.md`, `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `.gitignore`, `backend/` (removed), `frontend/` (removed), `build.bat` (removed), `installer/` (removed), `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md` (this entry)
- What changed: Phase 1 of retiring the C# build: (a) added a Windows installer for the desktop target (`desktop/installer/Husk.iss`, `desktop/scripts/dist-installer.cjs`, `npm run dist:installer`; the new .iss reuses the old C# installer AppId so an existing install upgrades in place and removes the shipped WebView2 Runtime files via [InstallDelete]); (b) switched CI (`.github/workflows/build.yml`, `release.yml`) to build the desktop target (test, typecheck, build, portable, installer) for pushes, pull requests, and `v*` tags; (c) added "Restart as administrator": new `husk:app:isAdmin` / `husk:app:restartAdmin` IPC via new `desktop/electron/services/windows-admin.cjs` (isElevated probe + PowerShell Start-Process -Verb RunAs relaunch), `husk:app:state` now includes an `admin` flag, the preload exposes `isAdmin`/`restartAdmin`, types add them, the sidebar shows "Administrator" or a restart button; (d) fixed stale copy in `desktop/src/app/page.tsx` (removed the "use the current C# Husk build…" placeholder text) and updated README/CLAUDE/AGENTS/CONTRIBUTING; (e) ran a real large-ROM backup + restore: Super Mario Odyssey `.nsp` (5,611,009,601 bytes) backed up to a temp folder and restored into a custom folder, restored size matched the original. Phase 2 (removal): deleted `backend/`, `frontend/`, `build.bat`, `installer/`; cleaned `.gitignore` (removed `dist/`, `bin/`, `obj/`, `/lib/` build.bat entries); updated README, CLAUDE.md, AGENTS.md, CONTRIBUTING.md, desktop/README.md, CHANGELOG.md, requests logs.
- Heads-up for the other agent: The legacy C# app is now removed. Do not build on `backend/`, `frontend/`, `build.bat`, or `installer/`; those paths only exist in git history. The desktop app is the only target.
- Verified how / not verified: `npm test` (52 passing, includes windows-admin tests), `npm run typecheck`, `npm run build`, `node --check` on modified main/preload/services, `npm run dist:installer` (compiled with Inno Setup 7.1.1; silent install to a temp folder produced `Husk.exe`, Chromium/Electron files and `resources/app`, no WebView2 Runtime DLLs). Real large-ROM backup+restore passed (size match). Not verified: running the installed app end-to-end, the admin relaunch (not elevated on this machine).

### W-012 — opencode — Complete project history and timeline
- When: 2026-12-15 17:15
- Agent: opencode
- For request: R-013
- Status: Done
- Files touched: `HISTORY.md` (new), `README.md`, `CHANGELOG.md`, `requests/REQUEST_LOG.md` (R-013; updated statuses of R-010/R-011), `requests/WORK_LOG.md` (this entry)
- What changed: Wrote `HISTORY.md`, a single complete narrative/timeline synthesized from git history, `REQUEST_LOG.md`, `WORK_LOG.md`, and `CHANGELOG.md`: GameVault origin and rename; C# WinForms → WebView2 HTML UI → responsiveness/scan-cache/integrity phase; multi-agent coordination setup (R-007–R-009); desktop Electron/Next.js foundations; full Library/Clips/art/multi-kind backup port; restore port; clip playback with multi-track audio, per-track volume option, trim/frame export and FFmpeg download; pause/resume/cancel, activity, settings, clip delete, watchers; installer, CI/release switch, admin relaunch, real-data validation (Epic game, mGBA, clip folder, GBA ROM, 5.6 GB Switch ROM) and removal of the C# app; plus architecture/design decisions, a request/work-log index, verification ledger, known gaps/roadmap, and repo pointers. Linked it from the README repository map and added a CHANGELOG entry. Updated R-010/R-011 statuses to Done in `REQUEST_LOG.md` (only Status/Result lines) to match completed work.
- Heads-up for the other agent: `HISTORY.md` is the human-readable overview; the append-only `REQUEST_LOG.md` and `WORK_LOG.md` remain the source of truth. Update `HISTORY.md` when milestones, validation results, or decisions change.
- Verified how / not verified: Documentation only; cross-checked dates/commits against `git log` and existing logs. No code changed; tests not re-run for this docs-only change.

### W-013 — opencode — Fix desktop UX gaps, add notifications, preferences, schedules, updates, custom title bar, frontend/backend separation
- When: 2026-12-15 17:40
- Agent: opencode
- For request: R-014
- Status: Done
- Files touched (lock): `desktop/electron/main.cjs`, `desktop/electron/preload.cjs`, `desktop/electron/services/{settings,scheduler,notifications,updates,windows-admin,library-seen}.cjs` (new/changed), `desktop/src/types/husk.d.ts`, `desktop/src/lib/husk-api.ts`, `desktop/src/app/page.tsx`, `desktop/src/app/globals.css`, `desktop/src/components/{app-sidebar,settings-view,title-bar,notifications-view}.tsx`, `desktop/tests/{windows-admin,scheduler,notifications,updates,boundary}.test.cjs`, `desktop/scripts/dist-installer.cjs`, `desktop/API.md`, `README.md`, `HISTORY.md`, `CHANGELOG.md`, `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`
- What changed: (a) fixed `dist:installer` to run `next build` and verify `desktop/out/index.html` before packaging, so stale UI bundles can no longer ship; (b) wired real `ActivityView` and `SettingsView` into the app and removed the stale C# migration notice, “Desktop app” pill, technical bottom status bar, default Electron menu (`Menu.setApplicationMenu(null)`), placeholder branch, and sidebar Administrator footer; (c) frameless style-B window (`frame: false`) with integrated top-right notification bell + minimize/maximize/close controls, draggable top edge, `husk:window:*` IPC and `window-state` events; (d) persisted local notification store (`notifications.json`) + bell panel/toasts for backup/restore complete/cancelled/problems, new library items detected (`seen-library.json`, skipped on first scan), administrator-permission-needed on access-denied errors, update available, and scheduled-backup outcomes; (e) fixed restart-as-admin to await PowerShell/UAC via `restartElevated`, report `{ok,error}`, release/re-acquire single-instance lock, quit only on success, keep app open on cancel/failure; (f) Settings tabs: Preferences (Dark-only theme selector, startup page, confirmations, backup/restore defaults, auto update check), Backup schedule (master toggle, daily/weekly/biweekly/monthly/custom interval, day/time, per-type and per-item overrides, fresh-latest-copy behavior, optional run-when-closed per-user Windows Task Scheduler task `Husk.exe --scheduled-backup`, run-due-now, last/task status, `schedule-state.json`), Library & art, System (FFmpeg status/download, GitHub release update check with no auto-install, admin status/explanation/restart, data & log folder), and in-app About; (g) new services `scheduler.cjs`, `notifications.cjs`, `updates.cjs`, `library-seen.cjs`, updated `settings.cjs` with backward-compatible `preferences` and `schedule`, fixed `app-log.cjs` to reload previous log tail; (h) added `desktop/API.md` documenting the full typed `window.husk` contract, events, local files, and boundaries, plus boundary/contract tests ensuring `desktop/src/` has no Node/Electron imports and preload/types/api/main IPC stay in sync.
- Heads-up for the other agent: Owner explicitly asked OpenCode to work in both `desktop/electron/` and `desktop/src/` for this fix batch. Frontend/backend separation is now enforced by tests and documented in `desktop/API.md`; future frontend replacement only needs `desktop/src/` + `desktop/API.md`.
- Verified how / not verified: `npm test` (72 passing, including new scheduler/notifications/updates/admin/boundary tests), `npm run typecheck`, `npm run build`, `node --check` on main/preload/services/scripts, `npm run dist:installer` (fresh Next build + Inno Setup 7.1.1 compile; `desktop/release/Husk-Setup.exe` ~116 MB written 2026-12-15 17:59) and verified the packaged `portable/resources/app/out` contains the new Settings/notifications code and no old migration/“Desktop app” strings. Not verified: launching the newly built packaged app UI end-to-end because an older elevated portable instance was still running and holding `%AppData%\Husk` single-instance/taskbar state (its `desktop/release/portable` folder was renamed to `portable-old-run` to allow packaging); real Windows Task Scheduler registration/run and real UAC prompt behavior were not exercised on this machine (unit tests cover success/cancel/failure paths). Addendum (2026-12-15 18:05): the old elevated portable processes exited, `desktop/release/portable-old-run` was removed, and the freshly built `desktop/release/portable/Husk.exe` was launched with CDP and smoke-tested: title bar had Notifications/Minimize/Maximize/Close and no stale migration / "Desktop app" / Administrator strings; Settings showed all five tabs (Preferences, Backup schedule, Library & art, System, About) with schedule/per-type/per-item overrides, FFmpeg ready, update check, admin explanation, data/log folder, and About version 0.3.0; Activity showed the log file path and startup log line; Notifications panel opened; no runtime exceptions were observed. Still not verified: real Windows Task Scheduler registration/run (actual schtasks task execution) and real UAC prompt behavior on this machine.

### W-014 — opencode — UI/UX overhaul, backup versions/retention, version-aware restore, error reports
- When: 2026-12-15
- Agent: opencode
- For request: R-015
- Status: Done
- Files touched (lock): `desktop/electron/services/{settings,backup,backup-service,restore,retention,error-report,integrity}.cjs` (new/changed), `desktop/electron/{main,preload}.cjs`, `desktop/src/types/husk.d.ts`, `desktop/src/lib/husk-api.ts`, `desktop/src/lib/use-dialog.ts` (new), `desktop/src/app/{page.tsx,globals.css}`, `desktop/src/components/{app-sidebar,backup-panel,backups-view,clips-view,error-report-dialog,library-view,restore-view,settings-view}.tsx` (new/changed), `desktop/tests/{retention,restore-plan,error-report}.test.cjs` (new), `desktop/API.md`, `README.md`, `desktop/README.md`, `HISTORY.md`, `CHANGELOG.md`, `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`
- What changed: (a) UI/UX overhaul: 5-destination sidebar (Home, Library with Games/Emulators/ROMs/Clips tabs, Backups with Back up/Restore tabs, Activity, Settings), tokenized semantic dark stylesheet with Segoe UI Variable/Segoe UI and swappable `[data-theme]` blocks, SVG icons, focus-trap/Escape dialogs (`use-dialog.ts`), responsive layout at 1024×700/1360×860/1600×900, reduced-motion support, auto-dismissing transient status bar that clears on navigation, durable notifications/Activity, and global sidebar backup/restore job indicator; Library Clips tab embeds existing `ClipsView` (editor polish still deferred). (b) Versioned backup history + retention: `retention.cjs` stages in `.husk-work\<versionId>`, promotes new latest to legacy-compatible item root, archives previous latest under `.husk-history\<versionId>`, then prunes only after a successful backup; default keep 3, sanitized count 1–100 / keep-all / latest-only; pin/unpin/delete old versions; current/pinned/last version never pruned; scheduled backups create versions; optional deep SHA-256 hashing in `integrity.cjs` and `backup-service.cjs` verification with legacy fallback. (c) Version-aware restore: `restore.cjs` builds component catalogs and dry-run plans with per-item component selection, per-component `versionOverrides`, presets, original/custom targets, merge/replace conflict modes, clip custom targets, safety copies (aborting component if safety copy fails), opt-in `deleteAfterRestore` skipping pinned versions/failed components, and structured per-item/component results; `restore-view.tsx` implements the staged workspace with version timeline, pin/delete, override selects, plan preview, verify selected, progress, results, and retry. (d) Error reports: `error-report.cjs` builds sanitized local reports (path/username/secret redaction, logs opt-in), saves under `%AppData%\Husk\reports\`, opens prefilled `Ice54/Husk` GitHub issue; `error-report-dialog.tsx` preview/copy/save/open dialog; no automatic upload/telemetry. (e) Backend IPC/settings/types/preload/API docs updated for retention, versions, deep verify, restore plan/start, error report, job-state, and legacy page mapping (`clips -> library`, `backup/restore -> backups`).
- Heads-up for other agents: owner asked OpenCode to work in both renderer and backend for this batch. Existing backup layout (`Husk\PC Games|Emulators|ROMs|Clips`, `manifest.json`, `_about.txt`, `_integrity.jsonl.gz`) stays readable by legacy readers; version history is additive under each item folder. Restoring never deletes versions unless `deleteAfterRestore: true` is explicitly set.
- Verified how / not verified: `npm test` (85 passing, including new retention/restore-plan/error-report tests), `npm run typecheck`, `npm run build`, `node --check` on main/preload/services, and `npm run dist:installer` (fresh Next build + Inno Setup 7.1.1 compile; `desktop/release/Husk-Setup.exe` written 2026-12-16). Packaged-app CDP smoke on `desktop/release/portable/Husk.exe`: 5 nav destinations; Library 4 tabs including Clips; Backups tabs; Home retention label reflects saved setting; Settings → Versions & retention saved count 5 (>3), keep-all, and latest-only (cap 1–100 reflected in UI/state); error report dialog preview was sanitized (no username/temp path), Save wrote under `%AppData%\Husk\reports`, Escape closed the dialog, buttons included Copy/Save/Open GitHub issue (issue button not clicked to avoid opening a browser); fixture backup with 4 versions on a temp destination showed timeline chips, pinned badge, pin/unpin persisted, per-component version override updated plan tags, quick verify passed, and an end-to-end restore of 2 components used latest saves + older pinned game files with safety copies and left all 4 versions intact (no delete-after-restore); transient bar auto-dismissed ~4.5s and cleared immediately on nav; layouts at 1024×700/1360×860/1600×900 had no horizontal overflow or clipped buttons and no console exceptions. Smoke ran against the real app profile because APPDATA isolation was ignored by Electron; the fixture destination was temporarily set to `D:\husk-r015-smoke` and then settings were restored to the original destination `F:\`, retention `{ mode: 'count', keep: 3 }`, and `lastPage: home`; temp fixture/safety/report artifacts were removed. Not verified in packaged UI: deep SHA-256 verification (unit-tested), active job indicator with a real long-running backup/restore, actual GitHub browser open, and real multi-GB versioned/scheduled backup retention on a physical drive (unit tests use temp fixtures).
