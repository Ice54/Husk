# Security policy

## Supported versions

Husk is currently pre-1.0. Security fixes are made on the latest `main` branch and included in the next release.

| Version | Supported |
| --- | --- |
| Latest release / `main` | Yes |
| Older releases | No |

## Reporting a vulnerability

Please **do not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting on this repository:

1. Open the repository's **Security** tab.
2. Select **Report a vulnerability**.
3. Describe the issue, the affected version or commit, and steps to reproduce. Include whether it requires local access, a malicious backup, a crafted manifest, or another specific condition.

If private reporting is unavailable, contact the maintainer through a private channel listed on their GitHub profile before disclosing details publicly.

## What to expect

- An acknowledgement as soon as practical.
- A private discussion to confirm the issue and agree on a fix.
- Credit in the release notes if you would like it, once a fix is available.

## Scope

Husk runs locally and performs privileged filesystem work in the Electron main process. Areas of particular interest include:

- Path traversal or unsafe file writes during backup, restore, verification, or clip export.
- IPC validation gaps between the renderer and `desktop/electron/main.cjs`.
- Unsafe handling of legacy `GameVault`/`Husk` manifests, symlinks, or malformed archives.
- Leakage of paths, usernames, keys, or other secrets into diagnostics bundles, logs, or GitHub issue previews.
- Electron hardening regressions (context isolation, renderer sandboxing, `nodeIntegration`, or navigation controls).

Please do not include real API keys, personal save paths, or private game data in reports. A minimal disposable fixture is usually enough.
