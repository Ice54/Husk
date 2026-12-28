# Husk - project notes

Husk is a Windows game backup/restore tool. The only target is the desktop app in `desktop/`: a statically exported Next.js/React UI in Electron with a local Node process in Electron main behind a preload IPC bridge. `npm run dist:installer` (needs Inno Setup 6/7) produces the Windows installer plus a portable folder. Formerly GameVault; existing `GameVault` backup/manifest and `%AppData%\GameVault` settings compatibility is still supported.

## Working agreement

- Every request from the owner is appended to `requests/REQUEST_LOG.md` before work starts, and entries stay there permanently (only status/result lines change).
- UI work that needs a backend capability goes in `requests/FRONTEND_BACKEND.md` as an `FE-###` item; do not work around it on the wrong side.
- Several agents (Claude in the chat app, OpenCode) work on this repo. Read `AGENTS.md` and the latest entries of `requests/WORK_LOG.md` before changing anything, and log what you did there when you finish. Claude can only see the folder during a conversation, so the log is how it catches up on what the other agent did.

## Architecture

- `desktop/src/`: Next.js/React renderer only. Never import Node `fs`, Electron, or native APIs here; call typed methods exposed by `desktop/electron/preload.cjs` and documented in `desktop/API.md`.
- `desktop/electron/main.cjs`: Electron main process. It owns filesystem access and validates IPC. `desktop/electron/services/` contains local Node services (settings, drives, backup discovery/verification, scanning, backup/restore, retention, integrity, clips/media/ffmpeg helpers, scheduler, notifications, updates, error reports).
- `desktop/installer/Husk.iss` and `desktop/scripts/` contain packaging and Windows installer code (reuses the old C# installer AppId).
- `requests/FRONTEND_BACKEND.md`: request queue for UI work that needs a capability from either side.
- Backup layout: `Husk\PC Games|Emulators|ROMs|Clips\...`, each with `manifest.json` + `_about.txt` and a compressed size inventory on new backups. Older versions live under `.husk-history\<versionId>`, staging under `.husk-work\<versionId>`.

## Hard constraints

- Never run anything that can block (disk scans, drives, network shares, image encoding) on the UI thread.
- Keep the IPC boundary narrow: the renderer uses only the typed `window.husk` API (declared in `desktop/src/types/husk.d.ts`); it must not import Node, Electron, or native APIs. Keep context isolation on, `nodeIntegration` off, and `sandbox` on.
- No secrets, API keys, or private save paths in the repo, logs, issues, or screenshots.
- Be honest about what you verified. "Compiled" is not "ran on Windows".
- Backup/restore format must stay compatible with legacy manifests and legacy `GameVault` folders; do not change the layout or manifest fields without checking the port notes in the work log.
- Tests and packaged smokes must use disposable temp fixtures and isolated profiles, and clean up afterwards.

## Status / next

The ported vertical slices are complete in code: scanning (games, emulators, ROMs, clips), art lookup/caching, multi-kind backup writing, versioned backup history and configurable retention, version-aware restore with dry-run planning and safety copies, read-only and deep SHA-256 verification, clip playback with multi-track audio and per-track volume controls, trim/frame export, pause/resume/cancel, activity log, local sanitized diagnostics bundles, schedules, notifications, updates, preferences, and a Windows installer plus portable package.

Remaining open items (see `requests/WORK_LOG.md` and `HISTORY.md`):

1. Run the installer and packaged app on a clean Windows machine (install, launch, upgrade, uninstall, SmartScreen behavior for unsigned builds).
2. Decide whether to code-sign the executable and installer.
3. Test large game restores (13-99 GB local games) on real data.
4. Resume/low-priority I/O behavior for backup/restore on slow or interrupted destinations.
5. Verify real Windows Task Scheduler registration/run, UAC restart, and manual multi-monitor/DPI UI checks.
6. Keep GitHub metadata, releases, screenshots, and issue templates current as features change.
