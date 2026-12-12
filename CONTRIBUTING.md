# Contributing

## Language constraints (C#)

The C# side compiles with the csc.exe that ships with Windows, which means **C# 5**:

- No string interpolation (`$""`), `?.`, `nameof`, `out var`, auto-property initializers or expression-bodied members. Lambdas, `async`/`await` and LINQ are fine.
- Qualify `System.Windows.Forms.Timer`.
- Threads: `new Thread(new ThreadStart(delegate() { ... }))`, and marshal back to the UI with `UI(Action)`.
- Avoid CS0136 (reusing a variable name in a nested scope).
- Files are UTF-8 (`/codepage:65001`).

## Frontend/backend ownership

- `frontend/` owns the WebView interface: `index.html`, `ui.css`, and `ui.js`. It has no build step or external dependencies.
- `backend/` owns C# models, scanning, backup/restore, the WebView host, and the JSON bridge.
- The boundary is JSON messages: frontend `{cmd: ...}` to backend, backend `{evt: ...}` to frontend. Keep UI-only changes in `frontend/`; don’t edit C# to work around an unclear API.
- If the UI needs a new backend capability or event, add a request to `requests/FRONTEND_BACKEND.md` with the current behavior, requested contract, and acceptance criteria. The backend owner will implement it and update the status there.

The build embeds all three frontend files separately. For live editing, copy them to `dist\ui\index.html`, `dist\ui\ui.css`, and `dist\ui\ui.js`; each existing file overrides its embedded counterpart. F12 opens WebView developer tools.

## Building

Run `build.bat` (and `installer\build-installer.bat` for the installer). CI runs the same scripts, so a green build there means it compiles.

## Pull requests

Keep changes focused, and describe how you tested them (which launchers/emulators, which drive type).
