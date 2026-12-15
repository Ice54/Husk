const { execFile } = require('node:child_process');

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

// Builds the elevated relaunch used by the sidebar's "Restart as administrator".
// Packaged: Husk.exe. Dev: electron.exe with the project folder as the argument.
function restartCommand(execPath, args = []) {
  const argumentList = args.length ? ` -ArgumentList @(${args.map(quote).join(',')})` : '';
  return {
    file: 'powershell.exe',
    args: [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Start-Process -FilePath ${quote(execPath)}${argumentList} -Verb RunAs`,
    ],
  };
}

module.exports = { isElevated, quote, restartCommand };
