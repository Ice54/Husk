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

The ported vertical slices cover local settings, drive listing, destination selection, backup discovery, read-only and deep SHA-256 verification, scanning, versioned backup history with configurable retention (default latest 3, any count 1–100, latest-only, keep-all, pin/unpin/delete), version-aware restore planning/execution for games, emulators, ROMs and clips, cover art lookup, clip playback/editing, FFmpeg download, pause/cancel, the activity log, local sanitized diagnostics zip reports, and Settings (preferences, retention, backup schedule, SteamGridDB key, art cache, folders, system). The UI has 5 destinations (Home, Library with Games/Emulators/ROMs/Clips tabs, Backups with Back up/Restore tabs, Activity, Settings), semantic theme tokens, and transient status/active-job indicators. The scanners read the Steam registry and library VDF files, Epic manifests, GOG/Ubisoft/EA registry entries, well-known game folders on each drive, Minecraft/Prism/CurseForge launchers, itch.io, custom folders, emulator program/settings folders, console ROM roots and NVIDIA/Game Bar/manual clip folders. Game entries include Steam userdata saves and save folders matched by name under the usual Windows save roots. Backup writes the legacy `Husk\PC Games|Emulators|ROMs|Clips` layout with `manifest.json`, `_about.txt` and `_integrity.jsonl.gz` inventories; newer versions are staged in `.husk-work\<versionId>` and promoted to the item root, with the previous latest archived under `.husk-history\<versionId>` before pruning. Restore reproduces the legacy behavior for original/custom targets, Steam libraries and `appmanifest` files, Epic manifests, emulator program/settings separation, the `Documents\Husk ROMs` fallback and safety copies, and refuses manifest paths that escape the backup folder. Restore adds component/version selection, settings/saves/custom presets, per-component version overrides, merge/replace conflict modes, clip custom targets, dry-run plan previews, structured per-item results, and opt-in delete-after-restore (pinned versions skipped). It reads legacy GameVault/Husk manifests, including files saved with a UTF-8 BOM. Error reports build a concise GitHub issue template and a local sanitized diagnostics `.zip` bundle (`report.md`, optional `husk.log`, `diagnostics.json`, `settings-summary.json`, `README.txt`, optional screenshot; paths, usernames, destinations, keys, and secrets redacted); nothing is uploaded automatically, and the user attaches the zip manually on GitHub.

`tests/` covers settings migration, backup discovery/verification, the game/emulator/ROM/clip scanners, art cache keys, backup writing, version retention/pruning/pinning, restore for all four kinds plus restore planning/overrides/safety/cleanup, Steam/Epic restore details, error-report sanitization and diagnostics zip bundles, the scan cache, job control, media, ffmpeg, scheduler, notifications, updates, and windows-admin behavior against disposable temp folders. Run them with `npm test`.

For packaged smoke tests, set `HUSK_SMOKE_OPEN_EXTERNAL_LOG=<file>` before launching `Husk.exe`. The app appends the GitHub issue URL as a JSON line to that file instead of calling the default browser, so verification does not open stray browser tabs. Normal app runs ignore this variable.
