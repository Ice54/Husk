const { execFile, spawn } = require('node:child_process');

// Windows has no direct Node API for the process token, so this mirrors the C#
// `IsAdmin()` check by asking a command that only succeeds when elevated.
function isElevated(options = {}) {
  const exec = options.exec || execFile;
  return new Promise((resolve) => {
    exec('net', ['session'], { windowsHide: true, timeout: 5000 }, (error) => resolve(!error));
  });
}

// PowerShell single-quoted strings only need ' escaped (as ''), so paths with
// spaces, $ or backticks stay literal.
function quote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

// Builds the elevated relaunch used by Settings' "Restart as administrator".
// Packaged: Husk.exe. Dev: electron.exe with the project folder as the argument.
// Start-Process returns once the elevated process has been created, but throws
// when the user cancels UAC or the launch fails; the script captures that and
// reports a non-zero exit code instead of silently losing the request.
function restartCommand(execPath, args = []) {
  const argumentList = args.length ? ` -ArgumentList @(${args.map(quote).join(',')})` : '';
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    `  Start-Process -FilePath ${quote(execPath)}${argumentList} -Verb RunAs`,
    '  exit 0',
    '} catch {',
    '  [Console]::Error.WriteLine($_.Exception.Message)',
    '  exit 1',
    '}',
  ].join('\n');
  return {
    file: 'powershell.exe',
    args: ['-NoProfile', '-Command', script],
  };
}

// Spawns the relaunch helper and resolves only when PowerShell exits, so the
// caller knows whether UAC succeeded before quitting Husk.
function restartElevated(options = {}) {
  const execPath = options.execPath || '';
  const args = options.args || [];
  if (!execPath) return Promise.resolve({ ok: false, error: 'Could not locate the Husk executable.' });
  const spawnImpl = options.spawnImpl || spawn;
  const command = restartCommand(execPath, args);
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (!settled) { settled = true; resolve(result); } };
    let child;
    try {
      child = spawnImpl(command.file, command.args, {
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      done({ ok: false, error: error && error.message ? error.message : 'Could not start the administrator prompt.' });
      return;
    }
    let stderr = '';
    if (child.stderr && typeof child.stderr.on === 'function') {
      child.stderr.on('data', (chunk) => { if (stderr.length < 4000) stderr += String(chunk); });
    }
    child.once('error', (error) => done({ ok: false, error: error && error.message ? error.message : 'Could not start the administrator prompt.' }));
    child.once('close', (code) => {
      if (code === 0) { done({ ok: true, error: '' }); return; }
      const message = stderr.trim() || 'Administrator permission was cancelled or not granted.';
      done({ ok: false, error: message });
    });
  });
}

module.exports = { isElevated, quote, restartCommand, restartElevated };
