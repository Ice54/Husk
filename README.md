<div align="center">
  <img src="docs/assets/logo.svg" alt="Husk logo" width="88" height="88" />
  <h1>Husk</h1>
  <p><strong>Back up and restore your entire PC gaming setup.</strong><br />
  Games, saves, emulators, ROMs, and clips in one plain-folder backup.</p>
  <p>
    <a href="https://github.com/Ice54/Husk/actions/workflows/build.yml"><img src="https://github.com/Ice54/Husk/actions/workflows/build.yml/badge.svg?branch=main" alt="Build status" /></a>
    <a href="https://github.com/Ice54/Husk/releases/latest"><img src="https://img.shields.io/github/v/release/Ice54/Husk?label=release&color=d9a25a" alt="Latest release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/Ice54/Husk?color=d9a25a" alt="MIT license" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-2c312b" alt="Windows 10 and 11" />
  </p>
  <img src="docs/assets/banner.svg" alt="Husk - local game backup for Windows" width="100%" />
</div>

## Download

Get the latest build from **[Releases](https://github.com/Ice54/Husk/releases/latest)**:

- **`Husk-Setup.exe`** - Windows installer.
- **`Husk-portable.zip`** - extract and run `Husk.exe`; nothing to install.

Husk runs on 64-bit Windows 10 and 11. Builds are currently unsigned, so Windows SmartScreen may show a warning the first time you launch the app.

## Screenshots

| Home | Library |
| --- | --- |
| ![Home screen](docs/screenshots/home.png) | ![Library screen](docs/screenshots/library.png) |
| **Restore** | **Versions & retention** |
| ![Restore versions and plan](docs/screenshots/restore.png) | ![Version retention settings](docs/screenshots/settings.png) |

Screenshots show Husk with a disposable sample library.

## Features

- **One backup for your whole setup.** Scan games and saves from Steam, Epic, GOG, Ubisoft Connect, EA, Xbox, Rockstar, Minecraft launchers, itch.io, and custom folders, plus known emulators, ROM folders, and NVIDIA/Game Bar/manual clip folders. Check what you want in Library, then back it up in one action.
- **Versioned backups with configurable retention.** Every successful backup adds a dated version. Keep the latest 3 by default, change the count from 1 to 100, keep only the latest, or keep everything. Pin versions you never want pruned, or delete old ones manually. Pruning runs only after a successful backup and never removes the current version, pinned versions, or the last remaining version.
- **Version-aware restore.** Restore by item, component, and version. Use presets (full backup, saves & settings, game files/primary, custom), pick individual components, and override the version for a specific component. Preview targets, conflicts, and safety copies before anything is written, and choose merge or replace conflict behavior. Safety copies are made before overwriting or deleting, and backup versions are kept unless you explicitly opt in to cleanup.
- **Read-only verification.** New backups include a compressed `_integrity.jsonl.gz` inventory. Enable deep SHA-256 hashing for new backups, then use **Verify selected** on the Restore page to check one or more backups. Verification reports missing files, size changes, hash mismatches, unsafe paths, and incomplete manifests.
- **Selectable suite themes.** Keep the default **Husk Amber** palette or switch to **PowerTools Obsidian** / **PowerTools Alabaster** in Settings → Appearance. When installed through the PowerTools all-tools installer, Husk reads the shared `%APPDATA%\PowerTools\suite-theme.json` theme on first run; an existing saved choice is never overwritten.
- **Clip viewer and editor.** Browse ShadowPlay recordings and screenshots in a themed gallery. When FFmpeg is available, embedded audio streams and matching mic/game/Discord sidecar files are mixed for playback, with per-track volume controls. Trim exports, frame captures, and playback all leave the original files untouched.
- **Scheduled backups.** Run backups daily, weekly, biweekly, monthly, or at a custom interval, with per-type and per-item overrides. Husk can also keep a fresh latest copy and optionally register a Windows Task Scheduler task that runs when the app is closed.
- **Local-first and private.** No account and no telemetry. Settings, logs, caches, and diagnostics stay under `%AppData%\Husk`. Network access is used only for optional cover art, the GitHub release check, and an FFmpeg download after you consent.
- **Built-in problem reports.** If something goes wrong, preview a concise GitHub issue and save a local sanitized diagnostics zip. Usernames, paths, destinations, keys, and secret-like values are redacted; nothing is uploaded automatically.

## Quick start

1. Launch Husk and choose a backup destination: an internal or removable drive, or another folder (including a network share).
2. Open **Library** and tick the games, emulators, ROMs, and clip folders you want to protect.
3. Open **Backups -> Back up** and start the backup. Each successful backup creates a new dated version.
4. To restore, open **Backups -> Restore**, select one or more backups, choose components and versions, review the plan, and start the restore. Use **Verify selected** first when you want to check a backup.

## Backup layout

Backups are ordinary folders you can browse in Explorer:

```text
Husk\
  _READ ME FIRST.txt
  PC Games\<launcher>\<game>\   current game files, saves, launcher data
  Emulators\<emulator>\          current program, settings, saves, firmware
  ROMs\<console>\<franchise>\   current ROMs and saves, plus _catalog.txt
  Clips\<game>\files\           recordings, screenshots, and matched audio files
```

Each item has a `manifest.json` used by restore, an `_about.txt`, and the integrity inventory. The newest version stays in the item folder, so existing readers and Explorer browsing keep working. Older dated versions live in a sibling `.husk-history\<versionId>` folder; in-progress writes stage in `.husk-work\<versionId>` and are promoted only when complete. Husk also reads legacy `GameVault` backup folders and `%AppData%\GameVault` settings.

## Architecture

Husk is a local Windows desktop app built with Electron and a statically exported Next.js/React UI:

```text
desktop/src/             React renderer (UI only; talks to the backend through window.husk)
desktop/electron/        Electron main process, preload bridge, and local Node services
desktop/scripts/         Packaging and installer scripts
desktop/installer/       Inno Setup installer definition
desktop/API.md           Typed window.husk contract, events, and local data files
docs/                    Repository images and screenshots
requests/                Development request queue and work logs
.github/                 CI, release workflow, and issue/PR templates
HISTORY.md               Long-form project history and timeline
CHANGELOG.md             User-facing change log
```

The renderer never imports Node, Electron, or native modules. Context isolation stays on, `nodeIntegration` stays off, and every backend capability goes through the typed `window.husk` API declared in `desktop/src/types/husk.d.ts` and exposed by `desktop/electron/preload.cjs`. See [`desktop/API.md`](desktop/API.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md) for the boundary rules and development workflow.

## Build from source

Requires Node.js 22.12 or newer. Building the installer also requires Inno Setup 6 or 7 on `PATH` (or `ISCC` set to its executable).

```powershell
cd desktop
npm ci
npm test
npm run typecheck
npm run build
npm run dist:portable      # portable app under desktop/release/
npm run dist:installer     # desktop/release/Husk-Setup.exe + desktop/release/portable
```

CI runs the tests, type-check, static build, portable package, installer build, and production dependency audit on `windows-latest` for pushes and pull requests. Pushing a `v*` tag runs the release workflow and publishes the installer and portable zip.

## Contributing

Contributions, bug reports, and launcher/emulator detection requests are welcome. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md), open an issue using the templates, and report security problems privately as described in [`SECURITY.md`](SECURITY.md).

- [`CHANGELOG.md`](CHANGELOG.md) - user-facing changes by date
- [`HISTORY.md`](HISTORY.md) - complete project history and timeline
- [`requests/REQUEST_LOG.md`](requests/REQUEST_LOG.md) and [`requests/WORK_LOG.md`](requests/WORK_LOG.md) - development request and work logs
- [`desktop/API.md`](desktop/API.md) - frontend/backend IPC contract

## License

MIT. See [`LICENSE`](LICENSE).
