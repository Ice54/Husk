# Changelog

## Unreleased
- Backup verification: new manifests include a compressed per-file size inventory; Restore can verify selected backups read-only. This detects missing files and size changes, not same-size corruption. Older backups receive basic checks.
- Repository layout: frontend assets are in `frontend/`, C# code in `backend/`, and frontend-to-backend API requests go in `requests/FRONTEND_BACKEND.md`.
- Startup scan cache: compressed scanner results are loaded immediately; low-priority scans run serially and refresh the cache after explicit, drive-change, or daily refreshes.
- Clip viewer: compact capture gallery, separate viewer/editor modes, background loading, and synchronized playback that mixes embedded and matching sidecar audio tracks by default. Clip backups include matched sidecar tracks.
- Frontend assets split into HTML, CSS, and JavaScript resources with a documented JSON bridge to the C# backend.
- Responsiveness: drive info, destination checks, cover-art encoding and the backup pre-checks no longer run on the UI thread; page updates are coalesced; a watchdog logs any UI stall (with the action that caused it) to husk.log; the page process is reloaded automatically if it crashes.
- Theme everywhere: dark title bar, in-page confirm/notice dialogs instead of grey Windows message boxes, and the clip player now uses the same colours.
- New interface: Home / Library / Restore / Activity / Settings, drawn with HTML in a WebView2 window. One-click "Back up everything now", drive cards, cover grid with details dialog.
- Windows installer (Inno Setup) that also installs the WebView2 runtime when missing.
- Project renamed from GameVault to Husk. Existing GameVault backups and settings are still recognised.
- Repo set up for GitHub: CI build, release workflow, docs.
