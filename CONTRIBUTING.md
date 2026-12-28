# Contributing to Husk

Thanks for helping improve Husk. Husk is a local-first Windows desktop app for backing up and restoring games, saves, emulators, ROMs, and clips. The app lives in `desktop/` and uses an Electron main process with a statically exported Next.js/React renderer.

## Prerequisites

- Windows 10 or 11 (64-bit) for running and packaging the app
- Node.js 22.12 or newer
- Inno Setup 6 or 7 on `PATH` (or `ISCC` set to its executable) only for building the installer

## Get started

```powershell
cd desktop
npm ci
npm run dev        # Next.js dev server + Electron
npm test           # Node service and boundary tests
npm run typecheck
npm run build
```

Useful packaging commands:

```powershell
npm run dist:portable      # portable app under desktop/release/
npm run dist:installer     # desktop/release/Husk-Setup.exe + desktop/release/portable
```

## Project layout and boundaries

- `desktop/src/` is the React/Next.js renderer. It must not import `node:fs`, `node:path`, Electron, or any native/backend module. Use the typed `window.husk` API in `desktop/src/types/husk.d.ts` through `desktop/src/lib/husk-api.ts`.
- `desktop/electron/main.cjs` owns windows, dialogs, filesystem access, validation, and IPC handlers.
- `desktop/electron/preload.cjs` exposes only the narrow `window.husk` bridge. Keep context isolation enabled, `nodeIntegration` off, and `sandbox` on.
- `desktop/electron/services/` holds local Node services: settings, drives, scanning, backup writing/discovery/verification, version retention, restore planning/execution, error reports, and clip/media helpers.
- `desktop/API.md` documents the full typed API, events, and local data files. Update it whenever the IPC contract changes.
- `desktop/installer/` and `desktop/scripts/` contain packaging and installer code.

When adding a UI capability that needs backend work, follow the three-step contract:

1. Declare the method and types in `desktop/src/types/husk.d.ts` (and `desktop/src/lib/husk-api.ts`).
2. Expose it in `desktop/electron/preload.cjs`.
3. Add a validated `ipcMain.handle` handler in `desktop/electron/main.cjs` and implement the service behind it.

Keep the existing contract stable once UI code consumes it. If the request crosses an ownership boundary, record it in `requests/FRONTEND_BACKEND.md` with the proposed contract and acceptance criteria.

## Engineering rules

- Never run something that can block on the UI thread (disk scans, drive probes, network shares, image encoding, large copies). Use the main process and cancellable services.
- Keep backup and restore compatible with existing `Husk` folders, manifests, and legacy `GameVault` data. Do not change the layout or manifest fields without checking the format notes in `HISTORY.md` and the work log.
- Never commit secrets, API keys, or private save paths.
- Tests must use disposable temporary folders and fixtures, never real game, save, or backup data.
- Be accurate in PR notes about what was verified. "Compiled" is not the same as "run on Windows".

## Tests and verification

Run `npm test` and `npm run typecheck` for every change. Run `npm run build` for renderer changes, and `npm run dist:installer` when packaging, Electron main code, or the installer changes.

For packaged smoke checks, launch `desktop/release/portable/Husk.exe` with `--remote-debugging-port` and an isolated `--user-data-dir`. Set `HUSK_SMOKE_OPEN_EXTERNAL_LOG=<file>` to record the GitHub issue URL instead of opening a real browser tab. Clean up temporary fixtures, profiles, safety copies, and screenshots afterwards.

## Pull requests

Keep changes focused and explain:

- What changed and why.
- Which launchers, emulators, drive types, or UI flows were tested, and how.
- What was not verified.

Before opening a PR:

- [ ] `npm test` passes in `desktop/`
- [ ] `npm run typecheck` passes (and `npm run build` for renderer changes)
- [ ] `npm run dist:installer` passes if packaging or Electron main code changed
- [ ] Renderer-only boundary is intact (no Node/Electron imports in `desktop/src/`)
- [ ] `desktop/API.md` is updated if the IPC contract changed
- [ ] `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`, `CHANGELOG.md`, and `HISTORY.md` are updated when appropriate

Use the issue templates for bugs and feature requests. Do not report security vulnerabilities in public issues; see [`SECURITY.md`](SECURITY.md).
