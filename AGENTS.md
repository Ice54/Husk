# Agent instructions for Husk

You are one of several agents working on this repository (Claude in the chat app, OpenCode, others). The owner coordinates. Read this file first, then `CLAUDE.md` (architecture and hard constraints).

## What Husk is
A Windows game, save, emulator, ROM and clip backup tool. C# 5 host (`backend/`) showing an HTML interface (`frontend/`) in WebView2, built with `build.bat`. `desktop/` is a Next.js + Electron port in progress.

## How we coordinate (mandatory)
1. **Read `requests/WORK_LOG.md`** (last ~10 entries) before you change anything. Entries marked `In progress` list files that another agent is editing: leave those files alone.
2. **Read `requests/REQUEST_LOG.md`** to see what the owner asked for and what is still open.
3. **Log your work.** For anything non-trivial, add an `In progress` entry to `requests/WORK_LOG.md` before you start, and set it to `Done` / `Blocked` / `Handoff` when you finish, saying what changed, which files, and how it was verified (compiled, run on Windows, previewed, or not run). Append only; never delete or rewrite other entries.
4. **New owner request?** Add it to `requests/REQUEST_LOG.md` (next `R-###`, in the owner's words) before starting.
5. **Cross-boundary needs.** A frontend change that needs backend support goes in `requests/FRONTEND_BACKEND.md` as an `FE-###` item with the JSON contract. Don't hack around it on the wrong side.

## Ownership (default; the owner may change it)
- Claude (chat): `frontend/`, `desktop/src/`.
- OpenCode agent: `backend/`, `desktop/electron/`.
- Anyone may edit outside their area when the owner asks. Log it clearly if you do.

## Hard rules
- C# is **C# 5**: no `$""`, `?.`, `nameof`, `out var`, auto-property initializers or expression-bodied members. Lambdas, async/await and LINQ are fine.
- Never run anything that can block (disk scans, drives, network shares, image encoding) on the UI thread.
- Bridge contract: page sends `{ "cmd": ... }`, C# sends `{ "evt": ... }` (see `HandleCmd()` in `backend/MainForm.cs`). If you change it, write the JSON shape in your work-log entry.
- No secrets, API keys or private save paths in the repo or in these logs.
- Be honest about what you verified. "Compiled" is not "ran on Windows".

## Building
`build.bat` produces `dist\Husk.exe`; `installer\build-installer.bat` produces the installer. The `desktop/` app has its own scripts in `desktop/package.json`.
