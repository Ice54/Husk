# Husk - project notes

All-in-one game/save backup tool for Windows. C# 5 WinForms, compiled with the built-in csc.exe via `build.bat` (no installs). Output: `Husk.exe`. Formerly named GameVault (renamed in Dec 2026 because the name collides with several existing GitHub projects); legacy `GameVault` backup folders, manifests and the `%AppData%\GameVault` folder are still handled.

## Hard constraints
- C# 5 only: no `$""`, `?.`, `nameof`, `out var`, expression-bodied members. Lambdas are fine.
- Qualify `System.Windows.Forms.Timer`. Use `new Thread(new ThreadStart(delegate() {...}))`; marshal to UI via `UI(Action)`.
- No compiler in the Claude cloud workspace: code has never been compiled by Claude. CI (`.github/workflows/build.yml`) is the source of truth for compile errors; fix those first.
- Avoid CS0136 (variable name reuse in nested scopes). Files are UTF-8 (`/codepage:65001`).

## Files (all under `src/`)
- Core.cs: models (GameEntry, SaveItem, BackupEntry...), `U` helpers, Settings, Scanner (Steam/Epic/GOG/Ubisoft/EA/etc.), SaveFinder, Runner (robocopy wrapper, CopyFile with .gvpart resume, Pause/Resume via NtSuspendProcess, Cancel).
- Launchers.cs: Prism/PolyMC/MultiMC, CurseForge, Minecraft, itch.io, offline-emulator saves.
- Emulators.cs: ~33 emulator definitions + ROM identification (headers, franchise keywords).
- Clips.cs / ClipBrowser.cs: NVIDIA ShadowPlay clips, shell thumbnails, WPF MediaElement player (ElementHost), ffmpeg trim/frame grab.
- Art.cs: cover art (Steam CDN, store search, optional SteamGridDB key, libretro thumbnails) with disk cache.
- Ui.cs / Dialogs.cs / MainForm.cs: owner-drawn dark UI (sidebar + CoverGrid), pages, scan orchestration.
- Jobs.cs: RunBackup / RunRestore. Backup layout: `Husk\PC Games|Emulators|ROMs|Clips\...` each with manifest.json + _about.txt.
- Program.cs, app.manifest; `build.bat` at the repo root.

## Status / next
1. UI redesign (agreed plan): Home / Library / Restore (+ gear menu for Settings/Log), one big "Back up everything now" button, first-run guide that picks the destination drive, plain labels ("Game files", "Save data"), advanced options hidden.
2. Test all functionality on real hardware; fix reported bugs.
3. Transfer to a slow NAS is slow: pause/resume + restartable copy exist; idea: bundle small files.
4. Check the first CI run and fix any compile errors it reports.
