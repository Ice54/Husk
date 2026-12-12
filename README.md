# Husk

Husk backs up and restores a Windows PC gaming setup: installed games, save data, emulators, ROMs, and recorded clips. Backups are plain folders you can browse in Explorer.

Windows 10/11, 64-bit. Use `Husk-Setup.exe` from Releases or the portable build. Husk uses the Microsoft Edge WebView2 Runtime; the installer downloads it if it is missing.

> **Project status:** early and still needs real-world testing of the current UI, installer, backup verification, and multi-track clip playback. Test with disposable data before trusting a backup.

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
frontend/       HTML, CSS, and JavaScript for the WebView interface
backend/        C# 5 app host, JSON bridge, scanning, backup/restore, integrity, clip player
requests/       Frontend-to-backend API request queue
installer/      Inno Setup installer
.github/        Build and release workflows
build.bat       Windows build entry point
lib/            WebView2 libraries downloaded by the build
```

Frontend and backend changes are intentionally separated. The frontend sends JSON `{cmd: ...}` messages; the C# host returns `{evt: ...}` messages. Keep UI-only work in `frontend/`. If frontend work needs a backend command, event, or data field, add a request to [`requests/FRONTEND_BACKEND.md`](requests/FRONTEND_BACKEND.md) with the requested contract and acceptance criteria instead of editing C# as a workaround. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the C# 5 rules and live-edit instructions.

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

CI runs the Windows build and installer scripts. A tag such as `v0.2.0` triggers the release workflow.

**Checks run so far:** Windows C# build succeeds; `node --check frontend/ui.js` succeeds; a small integrity smoke test passed an unchanged file and detected a changed file size. The full app, installer, real backup/restore, large/NAS verification, and FFmpeg audio mixing still need hands-on testing.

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
