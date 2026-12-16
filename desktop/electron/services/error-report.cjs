const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const ISSUE_BASE_URL = 'https://github.com/Ice54/Husk/issues/new';
const MAX_LOG_LINES = 120;

function redactSecrets(text) {
  let value = String(text || '');
  value = value.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/-]+=*/gi, '$1 [redacted]');
  value = value.replace(/\b(api[_-]?key|token|secret|password|passwd|authorization)\b(\s*[:=]\s*)([^\s,;]+)/gi, '$1$2[redacted]');
  value = value.replace(/\b(?:sk|pk|ghp|gho|github_pat)_[A-Za-z0-9_-]{8,}\b/g, '[redacted]');
  value = value.replace(/\b[0-9a-f]{32,}\b/gi, '[redacted]');
  return value;
}

function redactPaths(text, environment = {}) {
  let value = String(text || '');
  const profile = String(environment.profile || process.env.USERPROFILE || '').trim();
  // Quoted Windows and UNC paths (may contain spaces).
  value = value.replace(/"[A-Za-z]:\\[^"\r\n]*"/g, '"<local path>"');
  value = value.replace(/"\\\\[^"\r\n]+"/g, '"<local path>"');
  if (profile) {
    const escaped = profile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(escaped + '[^\\r\\n"\'<>|]*', 'gi'), '<local path>');
  }
  const appData = String(environment.appData || process.env.APPDATA || '').trim();
  if (appData) {
    const escaped = appData.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(escaped + '[^\\r\\n"\'<>|]*', 'gi'), '<local path>');
  }
  // Common environment-tokenized paths.
  value = value.replace(/%USERPROFILE%[^\r\n"'<>|]*/gi, '<local path>');
  value = value.replace(/%APPDATA%[^\r\n"'<>|]*/gi, '<local path>');
  value = value.replace(/%LOCALAPPDATA%[^\r\n"'<>|]*/gi, '<local path>');
  value = value.replace(/%PROGRAMDATA%[^\r\n"'<>|]*/gi, '<local path>');
  // Unquoted drive-letter and UNC paths. Redact to the end of the line/token so
  // folder names containing spaces are not left behind.
  value = value.replace(/\b[A-Za-z]:\\[^\r\n"'<>|]*/g, '<local path>');
  value = value.replace(/\\\\[^\r\n"'<>|]*/g, '<local path>');
  // Common POSIX home folders, in case a log line comes from tooling.
  value = value.replace(/\/(?:Users|home)\/[^\r\n"'<>|]*/g, '<local path>');
  return value;
}

function sanitizeText(text, options = {}) {
  let value = String(text || '').replace(/\r\n/g, '\n');
  const secrets = Array.isArray(options.secrets) ? options.secrets : [];
  for (const secret of secrets) {
    const clean = String(secret || '').trim();
    if (clean.length >= 3) value = value.split(clean).join('[redacted]');
  }
  value = redactPaths(value, { profile: options.profile, appData: options.appData });
  const username = String(options.username || process.env.USERNAME || '').trim();
  if (username.length >= 3) {
    value = value.replace(new RegExp(escapeRegExp(username), 'gi'), '<user>');
  }
  value = redactSecrets(value);
  return value;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatSchedule(schedule) {
  if (!schedule) return 'not configured';
  if (!schedule.enabled) return 'off';
  return `on (${schedule.frequency || 'daily'}, ${schedule.time || '02:00'}, run when closed: ${schedule.runWhenClosed ? 'yes' : 'no'})`;
}

function formatRetention(retention) {
  if (!retention) return 'keep latest 3 versions';
  if (retention.mode === 'all') return 'keep all versions';
  return `keep latest ${Number(retention.keep) || 3} version(s)`;
}

function buildReport(info = {}) {
  const includeLogs = info.includeLogs !== false;
  const version = info.appVersion || 'unknown';
  const lines = [];
  lines.push('# Husk problem report');
  lines.push('');
  lines.push('## What happened');
  lines.push('');
  lines.push('<!-- Describe what you were doing and what went wrong. -->');
  lines.push('');
  lines.push('## App');
  lines.push(`- Husk version: ${info.appName || 'Husk'} ${version}`);
  lines.push(`- Electron: ${info.electronVersion || 'unknown'}`);
  lines.push(`- Platform: ${info.platform || process.platform} ${info.arch || process.arch}`);
  lines.push(`- Windows: ${info.release || os.release()}`);
  lines.push(`- Build: ${info.packaged ? 'packaged' : 'development'}`);
  lines.push(`- Administrator: ${info.admin ? 'yes' : 'no'}`);
  lines.push('');
  lines.push('## Environment');
  lines.push(`- FFmpeg: ${info.ffmpegFound ? 'available' : 'not installed'}`);
  lines.push(`- Backup destination configured: ${info.destinationSet ? 'yes' : 'no'}`);
  lines.push(`- Automatic backups: ${formatSchedule(info.schedule)}`);
  lines.push(`- Scheduled task registration: ${info.taskOk === false ? 'problem' : 'ok'}`);
  lines.push(`- Version retention: ${formatRetention(info.retention)}`);
  lines.push(`- Deep verification hashes: ${info.deepVerify ? 'enabled' : 'off'}`);
  lines.push('');
  if (includeLogs) {
    const rawLogs = Array.isArray(info.logLines) ? info.logLines.slice(-MAX_LOG_LINES) : [];
    const logs = rawLogs
      .map((line) => sanitizeText(line, info))
      .join('\n')
      .trim();
    lines.push('## Recent activity (sanitized)');
    lines.push('');
    lines.push('```');
    lines.push(logs || 'No recent activity was recorded.');
    lines.push('```');
    lines.push('');
  } else {
    lines.push('## Recent activity');
    lines.push('');
    lines.push('Recent logs were not included in this report.');
    lines.push('');
  }
  lines.push('---');
  lines.push('Generated locally by Husk. Paths, usernames, and secrets are redacted before preview.');
  lines.push('');
  return lines.join('\n');
}

function githubIssueUrl(report, title = 'Problem report from Husk') {
  const safeTitle = sanitizeText(String(title || 'Problem report from Husk').slice(0, 120));
  const body = sanitizeText(String(report || '').slice(0, 6500));
  const params = new URLSearchParams({ title: safeTitle, body, labels: 'bug' });
  return `${ISSUE_BASE_URL}?${params.toString()}`;
}

function reportsDirectory(appData) {
  return path.join(appData || '', 'Husk', 'reports');
}

function reportFilename(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `husk-report-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.md`;
}

async function saveReport(appData, report) {
  const directory = reportsDirectory(appData);
  await fs.mkdir(directory, { recursive: true });
  const clean = String(report || '');
  let filename = reportFilename();
  let full = path.join(directory, filename);
  let suffix = 2;
  while (true) {
    try { await fs.access(full); filename = reportFilename().replace(/\.md$/, `-${suffix++}.md`); full = path.join(directory, filename); }
    catch { break; }
  }
  await fs.writeFile(full, clean, 'utf8');
  return { ok: true, path: full, directory, report: clean };
}

module.exports = {
  ISSUE_BASE_URL,
  buildReport,
  sanitizeText,
  redactSecrets,
  redactPaths,
  githubIssueUrl,
  reportsDirectory,
  saveReport,
  formatRetention,
};
