# Husk

Husk backs up and restores a Windows PC gaming setup: installed games, save data, emulators, ROMs, and recorded clips. Backups are plain folders you can browse in Explorer.

Windows 10/11, 64-bit. Use `Husk-Setup.exe` from Releases or the portable build. The desktop app uses the Electron/Chromium runtime; the Windows installer (Inno Setup) installs the portable desktop app. Legacy `GameVault` data is still migrated to `%AppData%\Husk`.

> **Project status:** the desktop app in `desktop/` is the primary target: 5-destination navigation (Home, Library incl. Clips tab, Backups, Activity, Settings), versioned backup history with configurable retention, version-aware staged restore (presets, per-component versions, plan/conflict/safety preview, structured results), clip playback with multi-track audio, per-track volume controls, trim/frame export, pause/resume/cancel, activity log, settings with preferences/automatic backups/updates/retention, local sanitized diagnostics zip bundles and issue reports, in-app notifications, custom window chrome, and a Windows installer plus portable package.

## What Husk does

- Detects PC games and saves from Steam, Epic, GOG, Ubisoft Connect, EA, and other launchers.
- Detects Minecraft launchers, itch.io games, emulators and their settings, ROMs, and game clips.
- Backs up everything in one action or lets you select individual items.
- Keeps dated backup versions per item. By default the latest **3** versions are kept; change it in **Settings → Versions & retention** (keep any number from 1 to 100, latest only, or keep all), pin versions you never want pruned, or delete old versions manually. Pruning happens only after a successful backup and never removes the current version, pinned versions, or the last remaining version.
- Restores by item, component, and version: use presets (full, saves & settings, game files/primary, custom), pick individual components, override the version for a specific component, preview the dry-run plan with targets/conflicts/safety copies, and choose merge or replace conflict behavior. Safety copies are made before overwriting or deleting; restoring does not delete backup versions unless you explicitly opt in.
- Supports pause, resume, and cancel for transfers.
- Shows NVIDIA ShadowPlay recordings in a themed gallery/viewer with a separate trim and frame-capture editor. When FFmpeg is available, embedded audio streams and recognized matching mic/game/Discord sidecar files are mixed together for playback. Originals are not changed.
- Caches scan results so later launches can show the last library immediately. Scan work is serialized and low priority; game-library changes and drive changes refresh detection, with a full cache refresh at least daily.

## Verify a backup

New backup items include a compressed `_integrity.jsonl.gz` inventory containing relative file paths and sizes. Enable **Deep verify new backups (SHA-256)** to also record per-file hashes. On **Backups → Restore**, select one or more backups and choose **Verify selected**; enable deep verification to check hashes when the backup recorded them. Verification is read-only and reports missing files, size changes, hash mismatches, unsafe paths, and incomplete manifests. Legacy backups without hashes fall back to inventory/size checks.

## Error reports

If something goes wrong, **Settings → System → Preview problem report…** builds a concise GitHub issue template plus a local, sanitized diagnostics bundle (`.zip` with `report.md`, optional `husk.log`, `diagnostics.json`, `settings-summary.json`, `README.txt`, and an optional screenshot; usernames, paths, destinations, keys, and secret-like values are redacted). Save the zip under `%AppData%\Husk\reports\`, then open a prefilled GitHub issue for `Ice54/Husk` and drag the zip into the issue (GitHub cannot attach files from a URL). Nothing is uploaded automatically.

## Using Husk

1. On **Home**, select a destination drive or choose **Another folder** (including a network share).
2. Open **Library** (Games / Emulators / ROMs / Clips) to tick items, then go to **Backups → Back up** and start the backup. Each successful backup adds a new dated version; old unpinned versions are pruned according to **Settings → Versions & retention** (default: keep latest 3).
3. On **Backups → Restore**, select backups, choose a preset or individual components and versions, review the plan preview, then start the restore. Use **Verify selected** first when you want to check a backup.

## Backup layout

```text
Husk\
  _READ ME FIRST.txt
  PC Games\<launcher>\<game>\   current game files, saves, launcher data
  Emulators\<emulator>\          current program, settings, saves, firmware
  ROMs\<console>\<franchise>\   current ROMs and saves, plus _catalog.txt
  Clips\<game>\files\           recordings, screenshots, and matched audio files
```

Each backup item has a `manifest.json` used by Restore, an `_about.txt`, and the integrity inventory. Everything else is ordinary files. Older dated versions of an item live in a sibling `.husk-history\<versionId>` folder; in-progress writes stage in `.husk-work\<versionId>` and are promoted only when complete. The newest version always stays in the legacy-compatible item folder, so existing readers and Explorer browsing continue to work. Husk also reads legacy `GameVault` backup folders and manifests.

## Repository map

```text
desktop/       Next.js/React + Electron/Node desktop target (primary)
requests/     Frontend-to-backend API request queue and request/work logs
.github/      Build and release workflows
HISTORY.md     Complete project history and timeline (old C# app -> desktop port)
```

The desktop target is separate: `desktop/src/` is the React renderer only; `desktop/electron/` is the local Node process behind a context-isolated preload IPC bridge. Keep UI-only work in the renderer. If a UI needs backend behavior, add a request to [`requests/FRONTEND_BACKEND.md`](requests/FRONTEND_BACKEND.md) with the proposed contract and acceptance criteria. The full typed IPC contract, events, and local data files are documented in [`desktop/API.md`](desktop/API.md); boundary tests enforce that `desktop/src/` never imports Node/Electron/backend code. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Build and test

The desktop app is the primary build (requires Node.js 22.12 or newer):

```powershell
cd desktop
npm ci
npm test
npm run typecheck
npm run build
npm run dist:portable      # desktop/release/Husk-portable-<version>-<stamp>
npm run dist:installer     # desktop/release/Husk-Setup.exe + desktop/release/portable (needs Inno Setup 6/7)
```

CI installs, type-checks, and builds the desktop target (tests, typecheck, build, portable package, installer) on `windows-latest` for pushes and pull requests, and for `v*` tags.

**Checks run so far:** `npm test` (85 passing, including retention, restore-plan, error-report, scheduler, notifications, updates, admin, and boundary tests) and `npm run typecheck` pass for `desktop/`; `npm run build` passes; `npm run dist:installer` produces the Windows installer after a fresh UI build (validated by a silent install to a temp folder); a real end-to-end backup+restore ran on the owner data (Epic game, mGBA emulator, clip folder, a small GBA ROM, and a real 5-16 GB Switch ROM with matching restored size).

## Desktop app

The Windows desktop target lives in `desktop/`. It uses a statically exported Next.js App Router UI, React, and an Electron shell. Electron's main process runs the local Node backend; the renderer has no direct Node access and uses a narrow preload bridge. The app remains local-first and does not upload game or save files. The UI has 5 destinations (Home, Library with Games/Emulators/ROMs/Clips tabs, Backups with Back up/Restore tabs, Activity, Settings), a semantic token layer for theming, Segoe UI Variable typography, auto-dismissing transient status messages, and a sidebar indicator for active backup/restore jobs. The window is frameless with integrated top-right controls (style B), and in-app notifications cover backup/restore outcomes, new library items, admin permission needs, updates, and scheduled runs. Settings includes Preferences, Versions & retention (default keep latest 3; any count 1–100, latest only, keep all, pin/delete versions), Backup schedule (daily/weekly/biweekly/monthly/custom with per-type and per-item overrides, dated versions per item, optional run-when-closed Windows Task Scheduler), Library & art, System (FFmpeg, updates, diagnostics bundle reports, administrator explanation/restart, data folder), and About.

The target connects to local settings migration/persistence, destination selection, fixed/removable drive listing, backup discovery, read-only backup verification, cached scanning for games, emulators, ROMs and clips (Steam, Epic, GOG/Ubisoft/EA registry entries, known game folders, Minecraft/Prism/CurseForge, itch.io, custom folders, general save-folder matching, emulator program/settings folders, console ROM roots), backup writing for all four kinds, and restore to original or custom locations (including Steam library/`appmanifest` and Epic manifest handling, emulator program/settings split, and a `Documents\Husk ROMs` fallback when an original ROM drive is missing). The Library page mirrors the classic cover grid (provider/console/franchise grouping, search, art, detail modal) with Clips as a Library tab. Clip playback, multi-track audio mixing, per-track volume controls, trim/frame export, pause/cancel, version-aware restore with dry-run planning and safety copies, the activity log, and the Settings (retention, SteamGridDB key, art cache, folders, diagnostics bundle reports) are ported as well.

### Migration checklist

1. ~~Port game detection.~~ Steam (registry + library VDF + manifests), Epic manifests, GOG/Ubisoft/EA registry entries, well-known game folders, Minecraft/Prism/CurseForge/itch.io, Steam userdata saves, general save-folder matching, and custom folders are ported. Emulator, ROM and clip scanning are ported too; cache invalidation checks still need review.
2. ~~Port restore and legacy GameVault restore compatibility; keep copy operations cancellable, resumable, and low-priority.~~ Restore for games, emulators, ROMs and clips is ported with original/custom targets, Steam and Epic manifest handling, emulator program/settings separation, a Documents ROM fallback and safety copies. Resume and low-priority I/O are still open; cancellation is wired through the IPC job.
3. ~~Port the compressed integrity inventory and read-only verification, including legacy behavior.~~ Backup discovery, read-only verification, and inventory writing on new backups are ported; verification is a separate read-only action and its state is not stored in the manifest.
4. ~~Port multi-track clip playback, sidecar matching, trim/frame capture, and FFmpeg consent/download behavior.~~ Clip playback/editing, FFmpeg download/decline/failure paths, and per-track volume controls are ported.
5. ~~Add progress, pause/cancel, logging, settings, and safe IPC validation for every backend operation.~~ These are ported (progress/pause/cancel for backup/restore, activity log, settings, typed IPC validation).
6. Add migration tests and disposable-folder end-to-end tests, then compare output against the legacy C# output on the same disposable data (the C# app is gone from the repo; compare against previously recorded expected layouts).
7. Decide whether to code-sign the Windows installer; unsigned builds may trigger SmartScreen warnings.

## Roadmap

### First: validate reliability

- Test a small backup to a disposable destination, verify it, restore it, and compare the restored files.
- Verify a missing file, a changed-size file, an incomplete/corrupt inventory, and a legacy backup without an inventory.
- Measure the extra metadata walk used to generate inventories, especially on a slow NAS or a backup with many small files.
- Test real recordings with multiple embedded audio streams and matching sidecar tracks. Check synchronization, seeking, mute/volume, FFmpeg download/decline/failure, and trimmed exports.
- Run the installer on a clean Windows machine; confirm the installed app launches and uninstall behavior works.

### Then: improve user value

- Add dated save-file versions and retention so a bad sync or corrupted save does not replace the only good copy.
- Add a restore preview/conflict report and per-item restore progress.
- Consider scheduled backups and bundling small files for slow network destinations, after measuring current performance.

### Before a broad release

- Test the UI and bridge on real Windows machines; CI compilation alone does not validate WebView behavior.
- Decide whether to code-sign the executable and installer; unsigned builds may trigger SmartScreen warnings.
- Keep `README.md`, `CONTRIBUTING.md`, `CLAUDE.md`, and `CHANGELOG.md` consistent with actual behavior.

## Network use and privacy

Husk uses the network for optional cover art, FFmpeg downloads after consent. It has no telemetry. Scan caches and logs are stored locally under `%AppData%\Husk`.

## License

MIT. See [`LICENSE`](LICENSE).
