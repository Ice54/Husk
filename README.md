# Husk

All-in-one backup and restore for your PC game library: games, save data, emulators, ROMs and recorded clips, in one plain-folder backup you can browse without the app.

Windows only. Built with C# 5 / WinForms, compiled by the compiler that already ships with Windows. No installs, no dependencies.

> **Status:** early. The code is compiled by CI on every push, but it has had limited real-world testing. Back up to a drive you can afford to experiment with first, and expect bugs.

## What it backs up

- **PC games and saves** from Steam, Epic, GOG, Ubisoft Connect, EA and other launchers
- **Minecraft launchers**: Prism / PolyMC / MultiMC, CurseForge, vanilla
- **itch.io** games and offline-emulator style save locations
- **Emulators** (~33 definitions) with their settings, so nothing needs re-setup after a restore
- **ROMs**, identified by header and franchise and sorted by console
- **Clips**: NVIDIA ShadowPlay recordings, with an in-app player, trim and frame grab (uses ffmpeg, downloaded on demand)
- Cover art from the Steam CDN, store search, libretro thumbnails and optionally SteamGridDB (bring your own API key in Settings)

Large transfers (e.g. to a NAS) can be paused, resumed and cancelled; interrupted file copies continue from where they stopped.

## Backup layout

```
Husk\
  _READ ME FIRST.txt
  PC Games\<launcher>\<game>\   game, saves, launcher data, _about.txt
  Emulators\<emulator>\         program, data, _about.txt
  ROMs\<console>\<franchise>\   roms + saves, _catalog.txt
  Clips\<game>\files\           recordings + screenshots
```

Each section carries a `manifest.json` that the Restore page uses. Everything else is ordinary files.

## Build

Requires Windows with .NET Framework 4.x (present by default on Windows 10/11).

```
git clone <this repo>
cd husk
build.bat
```

This produces `Husk.exe` in the repo root. CI (`.github/workflows/build.yml`) runs the same script on `windows-latest` and uploads the exe as an artifact.

## Project layout

| File | Purpose |
| --- | --- |
| `src/Core.cs` | Models, helpers, settings, library scanner, save finder, copy/robocopy runner |
| `src/Launchers.cs` | Minecraft launchers, CurseForge, itch.io, offline-emulator saves |
| `src/Emulators.cs` | Emulator definitions and ROM identification |
| `src/Clips.cs`, `src/ClipBrowser.cs` | Clip discovery, thumbnails, player, ffmpeg trim/grab |
| `src/Art.cs` | Cover art fetching and disk cache |
| `src/Ui.cs`, `src/Dialogs.cs`, `src/MainForm.cs` | Owner-drawn dark UI, pages, scan orchestration |
| `src/Jobs.cs` | Backup and restore jobs |

See [CONTRIBUTING.md](CONTRIBUTING.md) for the language constraints before sending changes.

## Network use

Husk only talks to the network for cover art (Steam CDN / store search, libretro, SteamGridDB if you add a key) and to download ffmpeg from gyan.dev if you use trim/frame grab and agree to the prompt. No telemetry.

## Migrating from GameVault

Husk was previously named GameVault. It still reads existing `GameVault` backup folders and migrates the `%AppData%\GameVault` settings folder on first run.

## License

MIT, see [LICENSE](LICENSE).
