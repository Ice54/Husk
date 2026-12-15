# Husk desktop target (Next.js / Electron)

This folder is the Windows desktop architecture: Next.js static-exported React UI plus a local Electron/Node process. It is the primary and only target; the legacy C# app has been removed.

## Run in development

```powershell
cd desktop
npm ci
npm run dev
```

The dev script starts Next.js and Electron. To build the Next static export and assemble a portable Electron folder on Windows:

```powershell
npm run dist:portable
```

This produces a versioned, timestamped folder under `desktop/release/` (or a fixed folder when `HUSK_PORTABLE_OUT` is set). `npm run dist:installer` (needs Inno Setup 6/7 on PATH or `ISCC`) produces the Windows installer plus the portable folder: `desktop/release/Husk-Setup.exe` and `desktop/release/portable`.

## Boundaries

- `src/` is frontend-only React/Next.js. It never imports `fs`, `path`, Electron, or Node APIs.
- `electron/main.cjs` owns native windows, IPC handlers, dialogs, and service wiring.
- `electron/preload.cjs` exposes only the narrow `window.husk` API. Keep context isolation enabled and do not enable renderer Node integration.
- `electron/services/` owns local settings, drive discovery, scanning, backup/restore, integrity verification, and clips/media/ffmpeg helpers.
- UI/backend changes should follow this sequence: define the typed method in `src/types/husk.d.ts`, expose it in preload, add a validated IPC handler, then implement the Node service. Keep the existing contract stable once consumers use it.

## Status

The ported vertical slices cover local settings, drive listing, destination selection, backup discovery, read-only verification, scanning, backup and restore for games, emulators, ROMs and clips, cover art lookup, clip playback/editing, FFmpeg download, pause/cancel, the activity log, and the Settings (SteamGridDB key, art cache, folders). The scanners read the Steam registry and library VDF files, Epic manifests, GOG/Ubisoft/EA registry entries, well-known game folders on each drive, Minecraft/Prism/CurseForge launchers, itch.io, custom folders, emulator program/settings folders, console ROM roots and NVIDIA/Game Bar/manual clip folders. Game entries include Steam userdata saves and save folders matched by name under the usual Windows save roots. Backup writes the legacy `Husk\PC Games|Emulators|ROMs|Clips` layout with `manifest.json`, `_about.txt` and `_integrity.jsonl.gz` inventories. Restore reproduces the legacy behavior for original/custom targets, Steam libraries and `appmanifest` files, Epic manifests, emulator program/settings separation, the `Documents\Husk ROMs` fallback and safety copies, and refuses manifest paths that escape the backup folder. It reads legacy GameVault/Husk manifests, including files saved with a UTF-8 BOM.

`tests/` covers settings migration, backup discovery/verification, the game/emulator/ROM/clip scanners, art cache keys, backup writing, restore for all four kinds, Steam/Epic restore details, the scan cache, job control, media, ffmpeg, and windows-admin behavior against disposable temp folders. Run them with `npm test`.
