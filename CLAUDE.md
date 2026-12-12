# Husk - project notes

All-in-one game/save backup tool for Windows. C# 5 backend + an HTML interface shown in a WebView2 window. Built by `build.bat` (Windows' own csc.exe; WebView2 DLLs are downloaded into `lib\` once). Installer: Inno Setup script in `installer\`. Formerly named GameVault (renamed Dec 2026 because the name collides with several GitHub projects); legacy `GameVault` backup folders, manifests and the `%AppData%\GameVault` folder are still handled.

## Hard constraints
- C# 5 only: no `$""`, `?.`, `nameof`, `out var`, auto-property initializers, expression-bodied members. Lambdas, async/await, LINQ are fine.
- Qualify `System.Windows.Forms.Timer`. Threads via `new Thread(new ThreadStart(delegate() {...}))`; marshal to the UI with `UI(Action)`.
- Avoid CS0136 (variable name reuse in nested scopes). Files are UTF-8 (`/codepage:65001`).
- The Claude cloud sandbox has no Windows/WPF/WebView2: it can syntax-check with Mono (`mcs -langversion:5`, WebView2 DLLs from the pywebview wheel, `backend/ClipBrowser.cs` stubbed) and preview `frontend/index.html` with a mock bridge, but cannot run the real app. CI / the user's machine are the source of truth.

## Architecture
- `frontend/`: `index.html`, `ui.css`, and `ui.js` are the WebView frontend, embedded as separate resources. `dist\ui\` files override the embedded versions for live editing.
- `backend/MainForm.cs`: owns app state and the JSON bridge. It serves the page at `https://husk.app/` (`/index.html`, `/ui.css`, `/ui.js`, `/art/{g|e|r|c}/{id}`). Commands are `{cmd}` from the page; events are `{evt}` to it. Keep this contract stable; frontend agents request changes in `requests/FRONTEND_BACKEND.md` rather than editing backend code.
- `backend/Core.cs`: models, `U` helpers, Settings, Scanner, SaveFinder, Runner (robocopy wrapper, `.gvpart` resume, pause/resume/cancel).
- `backend/ScanCache.cs`: compressed local scanner cache at `%AppData%\Husk\scan-cache.json.gz`; settings changes invalidate it, drive changes and age over 24 hours trigger refreshes.
- `backend/Integrity.cs`: creates compressed per-file path/size inventories and performs read-only verification. It deliberately does not hash contents.
- Other C# files are grouped in `backend/`: launchers, emulators/ROMs, clips/player, art, backup/restore jobs, and legacy WinForms helpers.
- `requests/FRONTEND_BACKEND.md`: frontend-to-backend API request queue; include a proposed JSON contract and acceptance criteria.
- Backup layout: `Husk\PC Games|Emulators|ROMs|Clips\...` each with manifest.json + _about.txt.

## Status / next
1. The WebView2 interface is new and has only been previewed with mock data; run it on Windows and fix what the real bridge reveals (WebView2 loader location, art URLs, dialogs).
2. Installer (`installer/Husk.iss`) is untested: needs a real Inno Setup run (also the WebView2 runtime download step).
3. Replace native MessageBox confirmations with in-page dialogs; add Restore progress per item; Library "Select" menu per launcher.
4. Transfer to a slow NAS is slow: pause/resume + restartable copy exist; idea: bundle small files.
5. Code signing for the exe/installer (SmartScreen warns on unsigned builds).
