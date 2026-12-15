# Contributing

## Language constraints (historical: C#)

The legacy C# side compiled with the csc.exe that ships with Windows, which meant **C# 5**:

- No string interpolation (`$""`), `?.`, `nameof`, `out var`, auto-property initializers, expression-bodied members. Lambdas, async/await and LINQ are fine.
- Qualify `System.Windows.Forms.Timer`.
- Threads: `new Thread(new ThreadStart(delegate() { ... }))`, and marshal back to the UI with `UI(Action)`.
- Avoid CS0136 (reusing a variable name in a nested scope).
- Files are UTF-8 (`/codepage:65001`).

The legacy C# app has been removed from the repository; this section is kept for history.

## Frontend/backend ownership

- `desktop/src/` owns the React/Next.js UI. It must not import `node:fs`, `node:path`, Electron, or other native modules; use the typed methods on `window.husk`.
- `desktop/electron/main.cjs` owns windows, dialogs, filesystem access, and IPC validation. `desktop/electron/services/` holds pure Node services (settings, drives, backup discovery/verification, scanning, backup/restore, integrity, clips/media/ffmpeg helpers).
- The boundary is narrow typed IPC: page sends `{ "cmd": ... }`, C# sends `{ "evt": ... }` (legacy contract); the desktop target uses `window.husk` IPC calls declared in `desktop/src/types/husk.d.ts`. Keep context isolation on, `nodeIntegration` off, and `sandbox` on.
- Adding a UI capability is a three-step change: declare the method in `desktop/src/types/husk.d.ts`, implement and validate the handler in `desktop/electron/main.cjs`, and expose it in `desktop/electron/preload.cjs`. Keep the existing contract stable once consumers use it.

## Building

The primary build is the desktop app:

```powershell
cd desktop
npm ci
npm test
npm run typecheck
npm run build
npm run dist:installer   # needs Inno Setup 6/7 on PATH or $env:ISCC
```

The desktop target requires Node.js 22.12 or newer for development/build tooling. Service tests must use disposable temp folders, never real game or backup data.

## Pull requests

Keep changes focused, and describe how you tested them (which launchers/emulators, which drive type).
