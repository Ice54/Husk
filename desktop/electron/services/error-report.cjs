const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createZip } = require('./zip.cjs');

const ISSUE_BASE_URL = 'https://github.com/Ice54/Husk/issues/new';
const MAX_LOG_LINES = 1000;
const MAX_LOG_BYTES = 256 * 1024;
const MAX_ISSUE_BODY = 6500;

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

function sanitizeValue(value, info) {
  if (typeof value === 'string') return sanitizeText(value, info);
  if (Array.isArray(value)) return value.map((entry) => sanitizeValue(entry, info));
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, entry] of Object.entries(value)) result[key] = sanitizeValue(entry, info);
    return result;
  }
  return value;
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

function padNumber(value) {
  return String(value).padStart(2, '0');
}

function bundleFilename(date = new Date()) {
  const value = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `husk-diagnostics-${value.getFullYear()}${padNumber(value.getMonth() + 1)}${padNumber(value.getDate())}-${padNumber(value.getHours())}${padNumber(value.getMinutes())}${padNumber(value.getSeconds())}.zip`;
}

function folderCounts(folders) {
  const source = folders && typeof folders === 'object' ? folders : {};
  const counts = {};
  for (const kind of ['games', 'emulators', 'roms', 'clips']) {
    counts[kind] = Array.isArray(source[kind]) ? source[kind].length : 0;
  }
  return counts;
}

function buildSettingsSummary(info = {}) {
  const prefs = info.preferences && typeof info.preferences === 'object' ? info.preferences : {};
  const schedule = info.schedule && typeof info.schedule === 'object' ? info.schedule : {};
  const retention = info.retention && typeof info.retention === 'object' ? info.retention : {};
  const categories = schedule.categories && typeof schedule.categories === 'object' ? schedule.categories : {};
  const overrides = schedule.overrides && typeof schedule.overrides === 'object' ? schedule.overrides : {};
  return {
    preferences: {
      theme: String(prefs.theme || 'dark'),
      startupPage: String(prefs.startupPage || 'home'),
      backupIncludeGame: prefs.backupIncludeGame !== false,
      backupIncludeSaves: prefs.backupIncludeSaves !== false,
      backupDeepVerify: prefs.backupDeepVerify === true,
      restoreSafety: prefs.restoreSafety !== false,
      confirmRestore: prefs.confirmRestore !== false,
      autoCheckUpdates: prefs.autoCheckUpdates !== false,
    },
    schedule: {
      enabled: schedule.enabled === true,
      frequency: String(schedule.frequency || 'monthly'),
      intervalDays: Number(schedule.intervalDays) || 30,
      dayOfWeek: Number(schedule.dayOfWeek) || 0,
      dayOfMonth: Number(schedule.dayOfMonth) || 1,
      time: String(schedule.time || '02:00'),
      runWhenClosed: schedule.runWhenClosed === true,
      categories: {
        games: String(categories.games || 'inherit'),
        emulators: String(categories.emulators || 'inherit'),
        roms: String(categories.roms || 'inherit'),
        clips: String(categories.clips || 'inherit'),
      },
      itemOverrideCount: Object.keys(overrides).length,
    },
    retention: {
      mode: retention.mode === 'all' ? 'all' : 'count',
      keep: Math.max(1, Math.min(100, Number(retention.keep) || 3)),
    },
    destinationConfigured: info.destinationSet === true,
    deepVerification: info.deepVerify === true,
    customFolders: folderCounts(info.folders),
  };
}

function buildDiagnostics(info = {}) {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    app: {
      name: String(info.appName || 'Husk'),
      version: String(info.appVersion || 'unknown'),
      electron: String(info.electronVersion || 'unknown'),
      chrome: String(info.chromeVersion || 'unknown'),
      node: String(info.nodeVersion || 'unknown'),
      packaged: info.packaged === true,
      administrator: info.admin === true,
    },
    system: {
      platform: String(info.platform || process.platform),
      arch: String(info.arch || process.arch),
      osRelease: String(info.release || os.release()),
      locale: String(info.locale || ''),
    },
    environment: {
      ffmpegAvailable: info.ffmpegFound === true,
      destinationConfigured: info.destinationSet === true,
      automaticBackups: formatSchedule(info.schedule),
      scheduledTask: info.taskOk === false ? 'problem' : 'ok',
      retention: formatRetention(info.retention),
      deepVerification: info.deepVerify === true,
      logsIncluded: info.includeLogs !== false,
    },
  };
}

function buildReport(info = {}) {
  const includeLogs = info.includeLogs !== false;
  const includeScreenshot = info.includeScreenshot === true && Buffer.isBuffer(info.screenshot);
  const version = info.appVersion || 'unknown';
  const lines = [];
  lines.push('# Husk problem report');
  lines.push('');
  lines.push('## What happened');
  lines.push('');
  lines.push('<!-- Describe what you were doing and what went wrong. -->');
  lines.push('');
  lines.push('## Steps to reproduce');
  lines.push('');
  lines.push('1. ');
  lines.push('');
  lines.push('## Expected behavior');
  lines.push('');
  lines.push('');
  lines.push('## Actual behavior');
  lines.push('');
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
  lines.push('## Diagnostics bundle');
  lines.push('- `report.md` — this report template and environment summary');
  if (includeLogs) lines.push('- `husk.log` — sanitized recent activity log');
  else lines.push('- Recent activity logs were not included in this report');
  lines.push('- `diagnostics.json` — machine-readable environment details');
  lines.push('- `settings-summary.json` — safe settings subset (no paths, keys, or library names)');
  lines.push('- `README.txt` — what this bundle contains and how to attach it');
  if (includeScreenshot) lines.push('- `screenshot.png` — screenshot of the Husk window');
  lines.push('');
  lines.push('---');
  lines.push('Generated locally by Husk. Paths, usernames, and secrets are redacted before preview.');
  lines.push('');
  return lines.join('\n');
}

function issueCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function buildIssueBody(info = {}) {
  const includeLogs = info.includeLogs !== false;
  const includeScreenshot = info.includeScreenshot === true;
  const version = info.appVersion || 'unknown';
  const lines = [];
  lines.push('## What happened');
  lines.push('');
  lines.push('<!-- Describe what you were doing and what went wrong. -->');
  lines.push('');
  lines.push('## Steps to reproduce');
  lines.push('');
  lines.push('1. ');
  lines.push('');
  lines.push('## Expected behavior');
  lines.push('');
  lines.push('');
  lines.push('## Actual behavior');
  lines.push('');
  lines.push('');
  lines.push('## Environment');
  lines.push('');
  lines.push('| Field | Value |');
  lines.push('| --- | --- |');
  lines.push(`| App | ${issueCell(`${info.appName || 'Husk'} ${version} (${info.packaged ? 'packaged' : 'development'}, Administrator: ${info.admin ? 'yes' : 'no'})`)} |`);
  lines.push(`| System | ${issueCell(`${info.platform || process.platform} ${info.arch || process.arch} · Windows ${info.release || os.release()}`)} |`);
  lines.push(`| FFmpeg | ${info.ffmpegFound ? 'available' : 'not installed'} |`);
  lines.push(`| Backup destination configured | ${info.destinationSet ? 'yes' : 'no'} |`);
  lines.push(`| Automatic backups | ${issueCell(formatSchedule(info.schedule))} |`);
  lines.push(`| Version retention | ${issueCell(formatRetention(info.retention))} |`);
  lines.push(`| Deep verification hashes | ${info.deepVerify ? 'enabled' : 'off'} |`);
  lines.push('');
  lines.push('## Diagnostics');
  lines.push('');
  lines.push('- Husk generated a local diagnostics bundle (`husk-diagnostics-*.zip`) containing a structured report, environment details, settings summary, and sanitized activity log.');
  lines.push(`- Logs: ${includeLogs ? 'included in the diagnostics bundle (`husk.log`).' : 'not included in this report.'}`);
  lines.push(`- Screenshot: ${includeScreenshot ? 'included in the diagnostics bundle (`screenshot.png`).' : 'not included.'}`);
  lines.push('- Attach the `.zip` by dragging it into this issue. Paths, usernames, and secrets are redacted before preview.');
  lines.push('');
  return lines.join('\n');
}

function cleanLogLines(info) {
  const raw = Array.isArray(info.logLines) ? info.logLines : [];
  const clean = raw
    .map((line) => sanitizeText(line, info).replace(/\s+$/g, ''))
    .filter((line) => line.length > 0)
    .slice(-MAX_LOG_LINES);
  const selected = [];
  let bytes = 0;
  for (let index = clean.length - 1; index >= 0; index -= 1) {
    const line = clean[index];
    const lineBytes = Buffer.byteLength(line, 'utf8') + 1;
    if (lineBytes > MAX_LOG_BYTES) {
      const truncated = Buffer.from(line, 'utf8').subarray(-MAX_LOG_BYTES).toString('utf8').replace(/^\uFFFD+/, '');
      selected.unshift(`[earlier log truncated]\n${truncated}`);
      break;
    }
    if (bytes + lineBytes > MAX_LOG_BYTES) break;
    selected.unshift(line);
    bytes += lineBytes;
  }
  return selected;
}

function buildErrorBundle(info = {}, options = {}) {
  const title = sanitizeText(String(info.title || 'Problem report from Husk').slice(0, 120), info);
  const includeLogs = info.includeLogs !== false;
  const includeScreenshot = info.includeScreenshot === true && Buffer.isBuffer(info.screenshot) && info.screenshot.length > 0;
  const date = options.date instanceof Date ? options.date : new Date();
  const filename = bundleFilename(date);
  const bundleInfo = { ...info, includeLogs, includeScreenshot, title };
  const logLines = includeLogs ? cleanLogLines(bundleInfo) : [];
  const logText = includeLogs
    ? `${logLines.length ? logLines.join('\n') : 'No recent activity was recorded.'}\n`
    : '';
  const report = sanitizeText(buildReport(bundleInfo), bundleInfo);
  const issueBody = sanitizeText(buildIssueBody(bundleInfo), bundleInfo);
  const diagnostics = sanitizeValue(buildDiagnostics(bundleInfo), bundleInfo);
  const settingsSummary = sanitizeValue(buildSettingsSummary(bundleInfo), bundleInfo);
  const readme = [
    'Husk diagnostics bundle',
    '',
    'This archive was generated locally by Husk and is never uploaded automatically.',
    'Paths, usernames, secret-like values, and backup destinations are redacted.',
    '',
    'Contents:',
    '- report.md: structured problem report and environment summary',
    includeLogs ? '- husk.log: sanitized recent activity log' : '- (activity logs were not included)',
    '- diagnostics.json: machine-readable environment details',
    '- settings-summary.json: safe settings subset (no paths, keys, or library names)',
    includeScreenshot ? '- screenshot.png: screenshot of the Husk window' : '- (no screenshot included)',
    '',
    'How to attach:',
    '1. Open the GitHub issue in your browser.',
    '2. Drag this .zip file into the issue description or comment box.',
    '3. Review the preview and submit the issue.',
    '',
  ].join('\n');
  const files = [
    { name: 'report.md', data: report },
    ...(includeLogs ? [{ name: 'husk.log', data: logText }] : []),
    { name: 'diagnostics.json', data: `${JSON.stringify(diagnostics, null, 2)}\n` },
    { name: 'settings-summary.json', data: `${JSON.stringify(settingsSummary, null, 2)}\n` },
    { name: 'README.txt', data: readme },
    ...(includeScreenshot ? [{ name: 'screenshot.png', data: info.screenshot, compress: false }] : []),
  ];
  const entries = files.map((file) => file.name);
  return {
    title,
    filename,
    files,
    entries,
    report,
    issueBody,
    githubUrl: githubIssueUrl(issueBody, title),
    includeLogs,
    includeScreenshot,
    logLines: includeLogs ? logLines.length : 0,
    logBytes: includeLogs ? Buffer.byteLength(logText, 'utf8') : 0,
    diagnostics,
    settingsSummary,
  };
}

function githubIssueUrl(report, title = 'Problem report from Husk') {
  const safeTitle = sanitizeText(String(title || 'Problem report from Husk').slice(0, 120));
  const body = sanitizeText(String(report || '').slice(0, MAX_ISSUE_BODY));
  const params = new URLSearchParams({ title: safeTitle, body, labels: 'bug' });
  return `${ISSUE_BASE_URL}?${params.toString()}`;
}

function reportsDirectory(appData) {
  return path.join(appData || '', 'Husk', 'reports');
}

async function readLogTail(file, maxLines = MAX_LOG_LINES, maxBytes = MAX_LOG_BYTES) {
  try {
    const stat = await fs.stat(file);
    const readSize = Math.min(stat.size, maxBytes);
    if (readSize <= 0) return [];
    const handle = await fs.open(file, 'r');
    let text;
    try {
      const buffer = Buffer.alloc(readSize);
      await handle.read(buffer, 0, readSize, stat.size - readSize);
      text = buffer.toString('utf8');
    } finally {
      await handle.close();
    }
    if (stat.size > readSize) {
      const firstNewline = text.indexOf('\n');
      if (firstNewline >= 0) text = text.slice(firstNewline + 1);
    }
    text = text.replace(/^\uFFFD+/, '');
    let lines = text.split(/\r?\n/).map((line) => line.trimEnd()).filter(Boolean);
    if (lines.length > maxLines) lines = lines.slice(-maxLines);
    return lines;
  } catch {
    return [];
  }
}

async function saveErrorBundle(appData, bundle, date = new Date()) {
  if (!bundle || !Array.isArray(bundle.files)) throw new Error('Invalid diagnostics bundle.');
  const directory = reportsDirectory(appData);
  await fs.mkdir(directory, { recursive: true });
  const base = bundleFilename(date);
  let filename = base;
  let full = path.join(directory, filename);
  let suffix = 2;
  while (true) {
    try { await fs.access(full); filename = base.replace(/\.zip$/, `-${suffix++}.zip`); full = path.join(directory, filename); }
    catch { break; }
  }
  const archive = createZip(bundle.files, { date });
  await fs.writeFile(full, archive);
  return {
    ok: true,
    path: full,
    directory,
    filename,
    entries: bundle.entries,
    logLines: bundle.logLines,
    logBytes: bundle.logBytes,
    issueBody: bundle.issueBody,
    report: bundle.report,
  };
}

module.exports = {
  ISSUE_BASE_URL,
  MAX_LOG_LINES,
  MAX_LOG_BYTES,
  MAX_ISSUE_BODY,
  buildReport,
  buildIssueBody,
  buildSettingsSummary,
  buildDiagnostics,
  buildErrorBundle,
  sanitizeText,
  redactSecrets,
  redactPaths,
  githubIssueUrl,
  reportsDirectory,
  bundleFilename,
  readLogTail,
  saveErrorBundle,
  formatRetention,
};
