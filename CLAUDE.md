# Husk - project notes

Husk is a Windows game backup/restore tool. The primary target is the desktop app in `desktop/`: a statically exported Next.js/React UI in Electron with a local Node process in Electron main behind a preload IPC bridge; `npm run dist:installer` (needs Inno Setup) produces the Windows installer plus a portable folder. Former GameVault; legacy `GameVault` backups/manifests and `%AppData%\GameVault` settings are still handled (the legacy C# app has been removed).

## Working agreement
- Every request from the owner is appended to `requests/REQUEST_LOG.md` before work starts, and entries stay there permanently (only Status/Result lines change).
- UI work that needs a backend capability goes in `requests/FRONTEND_BACKEND.md` as an `FE-###` item; don't work around it in the wrong side.
- Several agents (Claude in the chat app, OpenCode) work on this repo. Read `AGENTS.md` and the latest entries of `requests/WORK_LOG.md` before changing anything, and log what you did there when you finish. Claude can only see the folder during a conversation, so the log is how it catches up on what the other agent did.

## Hard constraints
- Never run anything that can block (disk scans, drives, network shares, image encoding) on the UI thread.
- Keep the IPC boundary narrow: the renderer uses only the typed `window.husk` API (declared in `desktop/src/types/husk.d.ts`); it must not import Node, Electron, or native APIs. Keep context isolation on, `nodeIntegration` off, and `sandbox` on.
- No secrets, API keys or private save paths in the repo or in these logs.
- Be honest about what you verified. "Compiled" is not "ran on Windows".
- Backup/restore format must stay compatible with legacy manifests and legacy `GameVault` folders; do not change the layout or manifest fields without checking the port notes in the work log.

## Architecture
- `desktop/src/`: Next.js/React renderer only. Never import Node `fs`, Electron, or native APIs here; call typed methods exposed by `desktop/electron/preload.cjs`.
- `desktop/electron/main.cjs`: Electron main process. It owns filesystem access and validates IPC. `desktop/electron/services/` contains local Node services (settings, drives, backup discovery/verification, scanning, backup/restore, integrity, clips/media/ffmpeg helpers).
- `desktop/installer/Husk.iss` and `desktop/scripts/dist-installer.cjs`: Windows installer for the portable package (reuses the old C# installer AppId).
- `requests/FRONTEND_BACKEND.md`: request queue for UI work that needs a capability from either side.
- Backup layout: `Husk\PC Games|Emulators|ROMs|Clips\...` each with manifest.json + _about.txt + compressed size inventory on new backups.

## Status / next
All ported vertical slices are complete in code: scanning (games, emulators, ROMs, clips), art lookup/caching, multi-kind backup writing, restore (original/custom, Steam/Epic manifest handling, emulator program/data split, ROM drive fallback, safety copies), clip playback with multi-track audio, per-track volume controls, trim/frame export, pause/resume/cancel, activity log, settings, and a Windows installer plus portable package.
Remaining open items (see `requests/WORK_LOG.md`):
1. Run the installer and the packaged app on a clean Windows machine (clean-machine install/uninstall, SmartScreen for unsigned builds).
2. Consider code-signing the executable and installer.
3. Large game restore (13-99 GB local games) on real data; the 5-16 GB ROM backup+restore has been run and passed.
4. Resume/`.gvpart` behavior and low-priority I/O for backup/restore are still open.
