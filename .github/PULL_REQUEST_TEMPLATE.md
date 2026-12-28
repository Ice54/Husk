## Summary

<!-- What does this PR change, and why? Link any related issue. -->

## How this was tested

<!-- Which launchers/emulators, drive types, UI flows, or packaged checks were exercised? Be explicit about what was not verified. -->

## Checklist

- [ ] `npm test` passes in `desktop/`
- [ ] `npm run typecheck` passes (and `npm run build` for renderer changes)
- [ ] `npm run dist:installer` passes if packaging or Electron main code changed
- [ ] Renderer boundary is intact (`desktop/src/` has no Node/Electron/native imports)
- [ ] `desktop/API.md` is updated if the IPC contract changed
- [ ] `requests/REQUEST_LOG.md`, `requests/WORK_LOG.md`, `CHANGELOG.md`, and `HISTORY.md` are updated when appropriate
- [ ] No secrets, API keys, or private save paths are included
