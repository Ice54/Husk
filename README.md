# Husk

Husk backs up and restores a Windows PC gaming setup: installed games, save data, emulators, ROMs, and recorded clips. Backups are plain folders you can browse in Explorer.

Windows 10/11, 64-bit. Use `Husk-Setup.exe` from Releases or the portable build. Husk uses the Microsoft Edge WebView2 Runtime; the installer downloads it if it is missing.

> **Project status:** early and still needs real-world testing of the current UI, installer, backup verification, and multi-track clip playback. Test with disposable data before trusting a backup.
>
> **Next-stack migration:** `desktop/` is the new Next.js/React + Electron/Node target. It now scans, backs up and restores games, emulators, ROMs and clips with the legacy folder layout. Clip playback/editing and the FFmpeg download flow are still C#-only, so the C# build at the repository root remains the usable app until the remaining slices are ported and tested.

## What Husk does

- Detects PC games and saves from Steam, Epic, GOG, Ubisoft Connect, EA, and other launchers.
- Detects Minecraft launchers, itch.io games, emulators and their settings, ROMs, and game clips.
- Backs up everything in one action or lets you select individual items.
- Restores to original or chosen locations; existing files are overwritten only when they differ from the backup.
- Supports pause, resume, and cancel for transfers. Interrupted individual file copies can resume from `.gvpart` files.
- Shows NVIDIA ShadowPlay recordings in a themed gallery/viewer with a separate trim and frame-capture editor. When FFmpeg is installed, embedded audio streams and recognized matching mic/game/Discord sidecar files are mixed together for playback. Originals are not changed.
- Caches scan results so later launches can show the last library immediately. Scan work is serialized and low priority; game-library changes and drive changes refresh detection, with a full cache refresh at least daily.

## Verify a backup

New backup items include a compressed `_integrity.jsonl.gz` inventory containing relative file paths and sizes. On **Restore**, select one or more backups and choose **Verify selected**. Verification is read-only and reports missing files, size changes, unsafe paths, and incomplete manifests. It checks sizes, **not file hashes**, so it cannot detect corruption that leaves a file the same size. Older backups without an inventory receive basic manifest and folder checks only.

## Using Husk

1. On **Home**, select a destination drive or choose **Another folder** (including a network share).
2. Select **Back up everything now**, or use **Library** to select individual items.
3. On **Restore**, find backups, select the items, and start the restore. Use **Verify selected** first when you want to check a backup.

## Backup layout

```text
Husk\
  _READ ME FIRST.txt
  PC Games\<launcher>\<game>\   game files, saves, launcher data
  Emulators\<emulator>\          program, settings, saves, firmware
  ROMs\<console>\<franchise>\   ROMs and saves, plus _catalog.txt
  Clips\<game>\files\           recordings, screenshots, and matched audio files
```

Each backup item has a `manifest.json` used by Restore, an `_about.txt`, and the integrity inventory. Everything else is ordinary files. Husk also reads legacy `GameVault` backup folders and manifests.

## Repository map and ownership

```text
frontend/       HTML, CSS, and JavaScript for the current C#/WebView app
backend/        C# 5 app host, JSON bridge, scanning, backup/restore, integrity, clip player
desktop/        Next.js/React + Electron/Node migration target; not feature-complete yet
requests/       Frontend-to-backend API request queue
installer/      Inno Setup installer
.github/        Build and release workflows
build.bat       Windows build entry point
lib/            WebView2 libraries downloaded by the build
```

The current C# app keeps `frontend/` and `backend/` separate and exchanges JSON `{cmd: ...}` / `{evt: ...}` messages. The new target in `desktop/` is separate again: `desktop/src/` is React/Next.js, and `desktop/electron/` is the local Node process behind a context-isolated preload IPC bridge. Keep UI-only work in the frontend. If a UI needs backend behavior, add a request to [`requests/FRONTEND_BACKEND.md`](requests/FRONTEND_BACKEND.md) with the proposed contract and acceptance criteria. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for current build and C# 5 notes.

## Build and test

Requires Windows with .NET Framework 4.x and internet access on the first build:

```powershell
build.bat
```

This compiles `backend\*.cs`, embeds each frontend asset separately, and creates `dist\Husk.exe` with its required WebView2 DLLs. Run the executable from `dist\`.

To build the installer, install [Inno Setup 6](https://jrsoftware.org/isinfo.php), then run:

```powershell
installer\build-installer.bat
```

CI builds the current Windows C# app/installer and separately installs, type-checks, and builds the Next/Electron migration target. A tag such as `v0.2.0` triggers the current C# release workflow; Electron releases stay disabled until feature parity is reached.

**Checks run so far:** Windows C# build succeeds; `node --check frontend/ui.js` succeeds; a small integrity smoke test passed an unchanged file and detected a changed file size. The full app, installer, real backup/restore, large/NAS verification, and FFmpeg audio mixing still need hands-on testing.

## Next-stack desktop preview (migration in progress)

The new Windows desktop target lives in `desktop/`. It uses a statically exported Next.js App Router UI, React, and an Electron shell. Electron’s main process runs the local Node backend; the renderer has no direct Node access and uses a narrow preload bridge. The app remains local-first and does not upload game or save files.

```powershell
cd desktop
npm ci
npm run dev
```

To build the static UI and a portable Electron folder on Windows:

```powershell
npm run dist:portable
```

The current slice connects to local settings migration/persistence, destination selection, fixed/removable drive listing, backup discovery, read-only backup verification, cached scanning for games, emulators, ROMs and clips (Steam, Epic, GOG/Ubisoft/EA registry entries, known game folders, Minecraft/Prism/CurseForge, itch.io, custom folders, general save-folder matching, emulator program/settings folders, console ROM roots), backup writing for all four kinds, and restore to original or custom locations (including Steam library/`appmanifest` and Epic manifest handling, emulator program/settings split, and a `Documents\Husk ROMs` fallback when an original ROM drive is missing). The Library page mirrors the classic cover grid (provider/console/franchise grouping, search, art, detail modal) and clips live on their own page. **Clip playback/editing and the FFmpeg download flow are still C#-only, and pause/cancel is not wired into the Node backup writer yet.** Use the root `build.bat` C# app for those until they are ported and tested. The desktop target requires Node.js 22.12 or newer for development/build tooling. `npm test`, `npm run typecheck`, `npm run build`, and `npm run dist:portable` have passed, and the packaged app has been smoke-tested with the DevTools protocol against a real 60-game / 6-emulator / 26-clip-folder library plus a synthetic restore to original and custom folders.

### Migration checklist

1. ~~Port game detection.~~ Steam (registry + library VDF + manifests), Epic manifests, GOG/Ubisoft/EA registry entries, well-known game folders, Minecraft/Prism/CurseForge/itch.io, Steam userdata saves, general save-folder matching, and custom folders are ported. Emulator, ROM and clip scanning are ported too; cache invalidation checks still need review.
2. ~~Port restore and legacy GameVault restore compatibility; keep copy operations cancellable, resumable, and low-priority.~~ Restore for games, emulators, ROMs and clips is ported with original/custom targets, Steam and Epic manifest handling, emulator program/settings separation, a Documents ROM fallback and safety copies. Resume and low-priority I/O are still open; cancellation is wired through the IPC job.
3. ~~Port the compressed integrity inventory and read-only verification, including legacy behavior.~~ Backup discovery, read-only verification, and inventory writing on new backups are ported; verification is a separate read-only action and its state is not stored in the manifest.
4. Port multi-track clip playback, sidecar matching, trim/frame capture, and FFmpeg consent/download behavior.
5. Add progress, pause/cancel, logging, settings, and safe IPC validation for every backend operation.
6. Add migration tests and disposable-folder end-to-end tests, then compare output against the current C# app before switching the default build.
7. Package a signed/tested Windows installer only after parity; keep the C# build as the fallback until then.

## Roadmap

### First: validate reliability

- Test a small backup to a disposable destination, verify it, restore it, and compare the restored files.
- Verify a missing file, a changed-size file, an incomplete/corrupt inventory, and a legacy backup without an inventory.
- Measure the extra metadata walk used to generate inventories, especially on a slow NAS or a backup with many small files.
- Test real recordings with multiple embedded audio streams and matching sidecar tracks. Check synchronization, seeking, mute/volume, FFmpeg download/decline/failure, and trimmed exports.
- Run the installer on a clean Windows machine; confirm WebView2 Runtime detection/download and uninstall behavior.

### Then: improve user value

- Add dated save-file versions and retention so a bad sync or corrupted save does not replace the only good copy.
- Add a restore preview/conflict report and per-item restore progress.
- Consider scheduled backups and bundling small files for slow network destinations, after measuring current performance.

### Before a broad release

- Test the UI and bridge on real Windows machines; CI compilation alone does not validate WebView behavior.
- Decide whether to code-sign the executable and installer; unsigned builds may trigger SmartScreen warnings.
- Keep `README.md`, `CONTRIBUTING.md`, `CLAUDE.md`, and `CHANGELOG.md` consistent with actual behavior.

## Network use and privacy

Husk uses the network for optional cover art, FFmpeg downloads after consent, and the installer’s WebView2 Runtime download when needed. It has no telemetry. Scan caches and logs are stored locally under `%AppData%\Husk`.

## License

MIT. See [`LICENSE`](LICENSE).
