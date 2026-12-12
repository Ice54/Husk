# Husk Next.js / Electron migration target

This folder is the new Windows desktop architecture: Next.js static-exported React UI plus a local Electron/Node process. The C# application at the repository root remains the feature-complete build while parity is ported; this preview is not a replacement yet.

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

This produces a versioned, timestamped folder under `desktop/release/`; an installer for the Node target is intentionally deferred until feature parity is reached.

## Boundaries

- `src/` is frontend-only React/Next.js. It never imports `fs`, `path`, Electron, or Node APIs.
- `electron/main.cjs` owns native windows, IPC handlers, dialogs, and service wiring.
- `electron/preload.cjs` exposes only the narrow `window.husk` API. Keep context isolation enabled and do not enable renderer Node integration.
- `electron/services/` owns local settings, drive discovery, scanning, backup/restore, integrity verification, and clips as they are ported.
- UI/backend changes should follow this sequence: define the typed method in `src/types/husk.d.ts`, expose it in preload, add a validated IPC handler, then implement the Node service. Keep the existing contract stable once consumers use it.

## Migration status

The ported vertical slices cover local settings, drive listing, destination selection, backup discovery, read-only verification, and cached game scanning. The scanner reads the Steam registry and library VDF files, Epic manifests, GOG/Ubisoft/EA registry entries, well-known game folders on each drive, Minecraft/Prism/CurseForge launchers, itch.io, and custom folders, and attaches Steam userdata saves plus save folders matched by name under the usual Windows save roots. Emulators, ROMs, clips, backup, restore, pause/cancel, and progress for long operations are not migrated yet. Use the existing root `build.bat` and C# app for those operations until each Node service passes the migration checks in the root README.

`tests/` covers settings migration, backup discovery/verification, the game scanner, and the scan cache against disposable temp folders. Run them with `npm test`.
