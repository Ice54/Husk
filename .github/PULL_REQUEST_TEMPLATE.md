**What this changes**

**How I tested it** (which launchers/emulators, which drive type)

- [ ] `npm test` passes (in `desktop/`)
- [ ] `npm run typecheck` and `npm run build` pass (renderer only uses `window.husk`; no Node/Electron imports in `desktop/src/`)
- [ ] `npm run dist:installer` passes if packaging or Electron main code changed
- [ ] Logs/docs updated (`requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`, `CHANGELOG.md` if user-visible)
