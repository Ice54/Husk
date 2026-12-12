const { execFile } = require('node:child_process');

const powershellScript = String.raw`$ErrorActionPreference = 'SilentlyContinue'
$items = @([System.IO.DriveInfo]::GetDrives() | Where-Object {
  $_.DriveType -eq [System.IO.DriveType]::Fixed -or $_.DriveType -eq [System.IO.DriveType]::Removable
} | ForEach-Object {
  $ready = $false; $label = ''; $format = ''; $total = [long]-1; $free = [long]-1
  try { $ready = $_.IsReady; if ($ready) { $label = $_.VolumeLabel; $format = $_.DriveFormat; $total = $_.TotalSize; $free = $_.AvailableFreeSpace } } catch { $ready = $false }
  [pscustomobject]@{ root = $_.RootDirectory.FullName; label = $label; format = $format; type = $_.DriveType.ToString(); ready = $ready; total = $total; free = $free }
})
ConvertTo-Json -InputObject $items -Compress`;

function listDrives() {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', powershellScript], { windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      if (error) return reject(new Error(`Drive query failed: ${error.message}`));
      try {
        const parsed = JSON.parse(stdout.trim() || '[]');
        resolve((Array.isArray(parsed) ? parsed : [parsed]).filter(Boolean));
      } catch (parseError) {
        reject(new Error(`Could not parse drive list: ${parseError.message}`));
      }
    });
  });
}

module.exports = { listDrives };
