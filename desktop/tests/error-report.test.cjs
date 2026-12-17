const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const {
  MAX_LOG_BYTES,
  MAX_LOG_LINES,
  buildReport,
  buildIssueBody,
  buildErrorBundle,
  sanitizeText,
  githubIssueUrl,
  reportsDirectory,
  bundleFilename,
  readLogTail,
  saveErrorBundle,
} = require('../electron/services/error-report.cjs');

function readZip(buffer) {
  const entries = {};
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const dataStart = offset + 30 + nameLength + extraLength;
    const payload = buffer.subarray(dataStart, dataStart + compressedSize);
    entries[name] = method === 8 ? zlib.inflateRawSync(payload) : Buffer.from(payload);
    offset = dataStart + compressedSize;
  }
  assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
  assert.equal(buffer.readUInt32LE(buffer.length - 22), 0x06054b50);
  return entries;
}

function sampleInfo(overrides = {}) {
  return {
    appName: 'Husk',
    appVersion: '2.0.0',
    electronVersion: '39.0.0',
    chromeVersion: '134.0.0.0',
    nodeVersion: '22.14.0',
    platform: 'win32',
    arch: 'x64',
    release: '10.0.26100',
    locale: 'en-US',
    packaged: true,
    admin: false,
    ffmpegFound: true,
    destinationSet: true,
    schedule: { enabled: true, frequency: 'weekly', time: '03:30', runWhenClosed: true, categories: { games: 'inherit' }, overrides: { 'C:\\Users\\Alice\\Games\\Secret Title': 'weekly' } },
    retention: { mode: 'count', keep: 7 },
    taskOk: true,
    deepVerify: true,
    preferences: { theme: 'dark', startupPage: 'home', backupDeepVerify: true, restoreSafety: true },
    folders: { games: ['C:\\Users\\Alice\\Custom Games'], emulators: [], roms: [], clips: ['C:\\Users\\Alice\\Clips'] },
    destination: 'F:\\Private Backups',
    gridKey: 'super-secret-grid-key',
    profile: 'C:\\Users\\Alice',
    appData: 'C:\\Users\\Alice\\AppData\\Roaming',
    username: 'Alice',
    secrets: ['super-secret-grid-key'],
    logLines: [
      'Backup started for C:\\Users\\Alice\\Games\\Secret Title',
      'token=abc123',
      'SENTINEL_LOG_LINE backup C:\\Users\\Alice\\Saved Games\\Private.sav',
    ],
    ...overrides,
  };
}

test('report sanitization removes secrets, usernames, and full local paths', () => {
  const input = [
    'Bearer abc.def.ghi-123',
    'api_key=super-secret-value',
    'SteamGridDB key: 0123456789abcdef0123456789abcdef',
    'Failed to copy "C:\\Users\\Alice\\Saved Games\\My Game\\slot1.sav"',
    'restore source C:\\Users\\Alice\\Documents\\Husk Restore Safety\\run',
    'UNC path \\\\server\\share\\private\\save.dat',
    '%USERPROFILE%\\AppData\\Roaming\\Husk\\settings.json',
  ].join('\n');
  const clean = sanitizeText(input, {
    profile: 'C:\\Users\\Alice',
    username: 'Alice',
    secrets: ['super-secret-value'],
  });
  assert.doesNotMatch(clean, /Alice/);
  assert.doesNotMatch(clean, /super-secret-value/);
  assert.doesNotMatch(clean, /abc\.def\.ghi/);
  assert.doesNotMatch(clean, /0123456789abcdef/);
  assert.doesNotMatch(clean, /C:\\/);
  assert.doesNotMatch(clean, /\\\\server\\share/);
  assert.match(clean, /<local path>/);
  assert.match(clean, /\[redacted\]/);
});

test('buildReport includes app environment and references the diagnostics log file', () => {
  const report = buildReport(sampleInfo());
  assert.match(report, /Husk 2\.0\.0/);
  assert.match(report, /Windows: 10\.0\.26100/);
  assert.match(report, /Administrator: no/);
  assert.match(report, /FFmpeg: available/);
  assert.match(report, /keep latest 7 version/);
  assert.match(report, /Weekly|weekly/);
  assert.match(report, /husk\.log/);
  assert.match(report, /diagnostics\.json/);
  assert.doesNotMatch(report, /SENTINEL_LOG_LINE/);
  assert.doesNotMatch(report, /Alice/);
  assert.doesNotMatch(report, /abc123/);
  assert.doesNotMatch(report, /Secret Title/);

  const withoutLogs = buildReport(sampleInfo({ includeLogs: false }));
  assert.match(withoutLogs, /logs were not included/);
  assert.doesNotMatch(withoutLogs, /`husk\.log`/);

  const all = buildReport(sampleInfo({ retention: { mode: 'all', keep: 3 } }));
  assert.match(all, /keep all versions/);
});

test('buildIssueBody is a concise bug template without a log dump', () => {
  const body = buildIssueBody(sampleInfo());
  assert.match(body, /## What happened/);
  assert.match(body, /## Steps to reproduce/);
  assert.match(body, /## Expected behavior/);
  assert.match(body, /## Actual behavior/);
  assert.match(body, /## Environment/);
  assert.match(body, /## Diagnostics/);
  assert.match(body, /\| Field \| Value \|/);
  assert.match(body, /\| App \| Husk 2\.0\.0 \(packaged, Administrator: no\) \|/);
  assert.match(body, /\| FFmpeg \| available \|/);
  assert.match(body, /\| Version retention \| keep latest 7 version\(s\) \|/);
  assert.match(body, /\| Automatic backups \| on \(weekly, 03:30, run when closed: yes\) \|/);
  assert.match(body, /husk-diagnostics-\*\.zip/);
  assert.match(body, /Logs: included in the diagnostics bundle/);
  assert.match(body, /Screenshot: not included/);
  assert.doesNotMatch(body, /SENTINEL_LOG_LINE/);
  assert.doesNotMatch(body, /Recent activity/);
  assert.doesNotMatch(body, /Alice/);
  assert.doesNotMatch(body, /super-secret-grid-key/);

  const withoutLogs = buildIssueBody(sampleInfo({ includeLogs: false }));
  assert.match(withoutLogs, /Logs: not included/);
  const withShot = buildIssueBody(sampleInfo({ includeScreenshot: true }));
  assert.match(withShot, /screenshot\.png/);
});

test('buildErrorBundle creates sanitized report, log, diagnostics, settings, and README files', () => {
  const date = new Date(2026, 11, 17, 12, 30, 0);
  const bundle = buildErrorBundle(sampleInfo(), { date });
  assert.equal(bundle.filename, 'husk-diagnostics-20261217-123000.zip');
  assert.deepEqual(bundle.entries, ['report.md', 'husk.log', 'diagnostics.json', 'settings-summary.json', 'README.txt']);
  assert.equal(bundle.logLines, 3);
  assert.ok(bundle.logBytes > 0);
  assert.equal(bundle.includeLogs, true);
  assert.equal(bundle.includeScreenshot, false);

  const byName = Object.fromEntries(bundle.files.map((file) => [file.name, file.data]));
  for (const [name, content] of Object.entries(byName)) {
    const text = Buffer.isBuffer(content) ? content.toString('utf8') : String(content);
    assert.doesNotMatch(text, /Alice/, `${name} must not contain the username`);
    assert.doesNotMatch(text, /super-secret-grid-key/, `${name} must not contain the Grid key`);
    assert.doesNotMatch(text, /Private Backups/, `${name} must not contain the destination`);
    assert.doesNotMatch(text, /[A-Za-z]:\\/, `${name} must not contain drive paths`);
  }

  const log = String(byName['husk.log']);
  assert.match(log, /SENTINEL_LOG_LINE/);
  assert.match(log, /<local path>/);
  assert.match(log, /token=\[redacted\]/);
  assert.doesNotMatch(log, /Secret Title/);
  assert.ok(log.endsWith('\n'));

  const diagnostics = JSON.parse(String(byName['diagnostics.json']));
  assert.equal(diagnostics.schemaVersion, 1);
  assert.equal(diagnostics.app.name, 'Husk');
  assert.equal(diagnostics.app.version, '2.0.0');
  assert.equal(diagnostics.app.electron, '39.0.0');
  assert.equal(diagnostics.app.packaged, true);
  assert.equal(diagnostics.app.administrator, false);
  assert.equal(diagnostics.system.platform, 'win32');
  assert.equal(diagnostics.system.osRelease, '10.0.26100');
  assert.equal(diagnostics.environment.ffmpegAvailable, true);
  assert.equal(diagnostics.environment.destinationConfigured, true);
  assert.equal(diagnostics.environment.automaticBackups, 'on (weekly, 03:30, run when closed: yes)');
  assert.equal(diagnostics.environment.retention, 'keep latest 7 version(s)');
  assert.equal(diagnostics.environment.deepVerification, true);

  const summary = JSON.parse(String(byName['settings-summary.json']));
  assert.equal(summary.preferences.theme, 'dark');
  assert.equal(summary.preferences.backupDeepVerify, true);
  assert.equal(summary.retention.mode, 'count');
  assert.equal(summary.retention.keep, 7);
  assert.equal(summary.schedule.enabled, true);
  assert.equal(summary.schedule.frequency, 'weekly');
  assert.equal(summary.schedule.itemOverrideCount, 1);
  assert.equal(summary.customFolders.games, 1);
  assert.equal(summary.customFolders.clips, 1);
  assert.equal(summary.destinationConfigured, true);
  assert.equal(summary.destination, undefined);
  assert.equal(summary.folders, undefined);
  assert.doesNotMatch(String(byName['settings-summary.json']), /Secret Title/);

  assert.doesNotMatch(bundle.issueBody, /SENTINEL_LOG_LINE/);
  assert.doesNotMatch(bundle.report, /SENTINEL_LOG_LINE/);
  assert.ok(bundle.githubUrl.startsWith('https://github.com/Ice54/Husk/issues/new?'));
  const parsed = new URL(bundle.githubUrl);
  assert.equal(parsed.searchParams.get('title'), 'Problem report from Husk');
  assert.equal(parsed.searchParams.get('labels'), 'bug');
  assert.equal(parsed.searchParams.get('body'), bundle.issueBody);
  assert.doesNotMatch(parsed.searchParams.get('body'), /SENTINEL_LOG_LINE/);
  assert.match(String(byName['README.txt']), /drag this \.zip/i);
});

test('buildErrorBundle omits logs when disabled and adds opt-in screenshot', () => {
  const date = new Date(2026, 11, 17, 12, 30, 0);
  const withoutLogs = buildErrorBundle(sampleInfo({ includeLogs: false }), { date });
  assert.deepEqual(withoutLogs.entries, ['report.md', 'diagnostics.json', 'settings-summary.json', 'README.txt']);
  assert.equal(withoutLogs.logLines, 0);
  assert.equal(withoutLogs.logBytes, 0);
  assert.match(withoutLogs.issueBody, /Logs: not included/);
  const diagnostics = JSON.parse(String(withoutLogs.files.find((file) => file.name === 'diagnostics.json').data));
  assert.equal(diagnostics.environment.logsIncluded, false);

  const png = Buffer.from('fake-png-bytes');
  const withShot = buildErrorBundle(sampleInfo({ includeScreenshot: true, screenshot: png }), { date });
  assert.ok(withShot.entries.includes('screenshot.png'));
  assert.ok(withShot.files.find((file) => file.name === 'screenshot.png').data.equals(png));
  assert.match(String(withShot.files.find((file) => file.name === 'report.md').data), /screenshot\.png/);

  const shotWithoutFlag = buildErrorBundle(sampleInfo({ screenshot: png }), { date });
  assert.ok(!shotWithoutFlag.entries.includes('screenshot.png'));
});

test('buildErrorBundle caps log lines and bytes while keeping the newest tail', () => {
  const many = Array.from({ length: MAX_LOG_LINES + 250 }, (_, index) => `line-${index} ${'x'.repeat(160)}`);
  const capped = buildErrorBundle(sampleInfo({ logLines: many }));
  assert.equal(capped.logLines, MAX_LOG_LINES);
  const logText = String(capped.files.find((file) => file.name === 'husk.log').data);
  assert.ok(logText.includes(`line-${MAX_LOG_LINES + 249}`));
  assert.ok(!logText.includes('line-0 '));
  assert.ok(Buffer.byteLength(logText, 'utf8') <= MAX_LOG_BYTES + 32);

  const hugeLine = `huge-${'y'.repeat(MAX_LOG_BYTES + 1000)}`;
  const huge = buildErrorBundle(sampleInfo({ logLines: [hugeLine] }));
  assert.equal(huge.logLines, 1);
  const hugeLog = String(huge.files.find((file) => file.name === 'husk.log').data);
  assert.match(hugeLog, /earlier log truncated/);
  assert.ok(Buffer.byteLength(hugeLog, 'utf8') <= MAX_LOG_BYTES + 64);
});

test('GitHub issue URL is prefilled, sanitized, and capped', () => {
  const url = githubIssueUrl('Crash while copying "C:\\Users\\Alice\\save.dat"\napi_key=abc', 'Backup failed');
  assert.ok(url.startsWith('https://github.com/Ice54/Husk/issues/new?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), 'Backup failed');
  const body = parsed.searchParams.get('body');
  assert.match(body, /<local path>/);
  assert.doesNotMatch(body, /Alice/);
  assert.doesNotMatch(body, /api_key=abc/);
  assert.equal(parsed.searchParams.get('labels'), 'bug');
  const huge = githubIssueUrl('x'.repeat(9000));
  assert.ok(new URL(huge).searchParams.get('body').length <= 6500);
});

test('readLogTail reads only the newest lines from a log file', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-logtail-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const file = path.join(base, 'husk.log');
  await fs.writeFile(file, ['one', 'two', 'three', 'four', 'five'].join('\n') + '\n', 'utf8');
  assert.deepEqual(await readLogTail(file, 2), ['four', 'five']);
  assert.deepEqual(await readLogTail(file, 10, 12), ['four', 'five']);
  assert.deepEqual(await readLogTail(path.join(base, 'missing.log')), []);
});

test('saveErrorBundle writes a valid zip locally and avoids overwriting', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-report-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const date = new Date(2026, 11, 17, 12, 30, 0);
  const bundle = buildErrorBundle(sampleInfo(), { date });
  const saved = await saveErrorBundle(base, bundle, date);
  assert.equal(saved.ok, true);
  assert.equal(saved.filename, 'husk-diagnostics-20261217-123000.zip');
  assert.equal(path.dirname(saved.path), reportsDirectory(base));
  assert.equal(path.dirname(saved.path), path.join(base, 'Husk', 'reports'));
  assert.deepEqual(saved.entries, bundle.entries);
  assert.equal(saved.logLines, bundle.logLines);
  assert.equal(saved.logBytes, bundle.logBytes);
  assert.equal(saved.issueBody, bundle.issueBody);
  assert.equal(saved.report, bundle.report);

  const archive = readZip(await fs.readFile(saved.path));
  assert.deepEqual(Object.keys(archive), bundle.entries);
  assert.match(archive['husk.log'].toString('utf8'), /<local path>/);
  assert.doesNotMatch(archive['husk.log'].toString('utf8'), /Alice/);
  assert.equal(JSON.parse(archive['diagnostics.json'].toString('utf8')).app.version, '2.0.0');
  assert.match(archive['README.txt'].toString('utf8'), /never uploaded automatically/);

  const second = await saveErrorBundle(base, bundle, date);
  assert.equal(second.filename, 'husk-diagnostics-20261217-123000-2.zip');
  assert.notEqual(second.path, saved.path);
  assert.equal(bundleFilename(date), 'husk-diagnostics-20261217-123000.zip');
});
