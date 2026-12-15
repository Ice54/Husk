# Agent instructions for Husk

You are one of several agents working on this repository (Claude in the chat app, OpenCode, others). The owner coordinates. Read this file first, then `CLAUDE.md` (architecture and hard constraints).

## What Husk is
A Windows game, save, emulator, ROM and clip backup tool. The primary target is the desktop app in `desktop/` (Next.js/React UI in Electron with a local Node process behind a preload IPC bridge); the legacy C# app (`backend/`, `frontend/`, `build.bat`) has been removed.

## How we coordinate (mandatory)
1. **Read `requests/WORK_LOG.md`** (last ~10 entries) before you change anything. Entries marked `In progress` list files that another agent is editing: leave those files alone.
2. **Read `requests/REQUEST_LOG.md`** to see what the owner asked for and what is still open.
3. **Log your work.** For anything non-trivial, add an `In progress` entry to `requests/WORK_LOG.md` before you start, and set it to `Done` / `Blocked` / `Handoff` when you finish, saying what changed, which files, and how it was verified (compiled, run on Windows, previewed, or not run). Append only; never delete or rewrite other entries.
4. **New owner request?** Add it to `requests/REQUEST_LOG.md` (next `R-###`, in the owner's words) before starting.
5. **Cross-boundary needs.** A frontend change that needs backend support goes in `requests/FRONTEND_BACKEND.md` as an `FE-###` item with the JSON contract. Don't hack around it on the wrong side.

## Ownership (default; the owner may change it)
- Claude (chat): `desktop/src/`.
- OpenCode agent: `desktop/electron/`.
- Anyone may edit outside their area when the owner asks. Log it clearly if you do.

## Hard rules
- Never run anything that can block (disk scans, drives, network shares, image encoding) on the UI thread.
- Keep the IPC boundary narrow: the renderer uses only the typed `window.husk` API (declared in `desktop/src/types/husk.d.ts`); it must not import Node, Electron, or native APIs.
- No secrets, API keys or private save paths in the repo or in these logs.
- Be honest about what you verified. "Compiled" is not "ran on Windows".

## Building
The desktop app is the only target. `cd desktop; npm ci; npm run dist:installer` (needs Inno Setup 6/7 on PATH or `ISCC`) produces `desktop/release/Husk-Setup.exe` plus the portable folder `desktop/release/portable`.
