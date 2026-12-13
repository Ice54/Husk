# Husk - project notes

Husk is a Windows game backup/restore tool. The current feature-complete build is the legacy C# 5 + WebView2 app (`backend/` + `frontend/`), built by root `build.bat`; it remains the fallback until the Node app reaches parity. The new target is `desktop/`: React/Next.js static frontend in Electron, with Node in Electron main behind a preload IPC bridge. Formerly GameVault; legacy `GameVault` backups/manifests and `%AppData%\GameVault` settings are still handled.

## Working agreement
- Claude is the main **frontend developer** (`frontend/`, and `desktop/src/` when asked); the owner sometimes asks Claude for backend work too.
- Every request from the owner is appended to `requests/REQUEST_LOG.md` before work starts, and entries stay there permanently (only Status/Result lines change).
- Frontend work that needs a backend capability goes in `requests/FRONTEND_BACKEND.md` as an `FE-###` item; don't work around it in `backend/` unless the owner asks for backend work.
- Several agents (Claude in the chat app, OpenCode) work on this repo. Read `AGENTS.md` and the latest entries of `requests/WORK_LOG.md` before changing anything, and log what you did there when you finish. Claude can only see the folder during a conversation, so the log is how it catches up on what the other agent did.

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
- `requests/FRONTEND_BACKEND.md`: request queue for UI work that needs a capability from either backend. Include the current behavior, requested contract, and acceptance criteria.
- `desktop/src/`: Next.js/React renderer only. Never import Node `fs`, Electron, or native APIs here; call typed methods exposed by `desktop/electron/preload.cjs`.
- `desktop/electron/main.cjs`: Electron main process. It owns filesystem access and validates IPC. `desktop/electron/services/` contains local Node services; extend the narrow IPC contract rather than exposing `ipcRenderer` or Node to React.
- Run the migration target with `cd desktop; npm ci; npm run dev`. Build/check with `npm run typecheck`, `npm run build`, and `npm audit`. Root `build.bat` remains the C# fallback until feature parity and end-to-end backup/restore tests pass.
- Backup layout: `Husk\PC Games|Emulators|ROMs|Clips\...` each with manifest.json + _about.txt + compressed size inventory on new backups.

## Status / next
1. The Next/Electron app is a migration preview: local settings, folder choice, drive listing, backup discovery, read-only verification, and cached game scanning (Steam/Epic/GOG/Ubisoft/EA, known folders, Minecraft/itch/custom, save-folder matching) work. It does not back up or restore yet; emulators, ROMs, and clips remain C#-only.
2. Port scanners and cached results into isolated Node services; keep progress/events and the renderer IPC typed and validated.
3. Port backup/restore manifests, pause/resume/cancel, compressed integrity verification, and GameVault compatibility. Test on disposable data and compare outputs with the C# build.
4. Port multi-track clip playback/editor and settings/API-key behavior. Test real capture files and FFmpeg download/decline/failure paths.
5. Only after parity: switch the default build/release to Electron, test the installer and portable package on clean Windows machines, then consider signing and NAS small-file bundling.
