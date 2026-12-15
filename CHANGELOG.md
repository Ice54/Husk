# Changelog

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
