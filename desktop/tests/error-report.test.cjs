const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  buildReport,
  sanitizeText,
  githubIssueUrl,
  reportsDirectory,
  saveReport,
} = require('../electron/services/error-report.cjs');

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

test('buildReport includes app environment and optionally sanitized logs', () => {
  const info = {
    appName: 'Husk',
    appVersion: '2.0.0',
    electronVersion: '39.0.0',
    platform: 'win32',
    arch: 'x64',
    release: '10.0.26100',
    packaged: true,
    admin: false,
    ffmpegFound: true,
    destinationSet: true,
    schedule: { enabled: true, frequency: 'weekly', time: '03:30', runWhenClosed: true },
    retention: { mode: 'count', keep: 7 },
    taskOk: true,
    deepVerify: true,
    profile: 'C:\\Users\\Alice',
    username: 'Alice',
    logLines: ['Backup started for C:\\Users\\Alice\\Games\\Secret Title', 'token=abc123'],
  };
  const report = buildReport(info);
  assert.match(report, /Husk 2\.0\.0/);
  assert.match(report, /Windows: 10\.0\.26100/);
  assert.match(report, /Administrator: no/);
  assert.match(report, /FFmpeg: available/);
  assert.match(report, /keep latest 7 version/);
  assert.match(report, /Weekly|weekly/);
  assert.match(report, /Recent activity \(sanitized\)/);
  assert.doesNotMatch(report, /Alice/);
  assert.doesNotMatch(report, /abc123/);
  assert.doesNotMatch(report, /Secret Title/);

  const withoutLogs = buildReport({ ...info, includeLogs: false });
  assert.doesNotMatch(withoutLogs, /Recent activity \(sanitized\)/);
  assert.match(withoutLogs, /Recent logs were not included/);

  const all = buildReport({ ...info, retention: { mode: 'all', keep: 3 } });
  assert.match(all, /keep all versions/);
});

test('GitHub issue URL is prefilled and sanitized', () => {
  const url = githubIssueUrl('Crash while copying "C:\\Users\\Alice\\save.dat"\napi_key=abc', 'Backup failed');
  assert.ok(url.startsWith('https://github.com/Ice54/Husk/issues/new?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), 'Backup failed');
  const body = parsed.searchParams.get('body');
  assert.match(body, /<local path>/);
  assert.doesNotMatch(body, /Alice/);
  assert.doesNotMatch(body, /api_key=abc/);
  assert.equal(parsed.searchParams.get('labels'), 'bug');
});

test('saveReport writes a local markdown report under AppData/Husk/reports', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-report-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const saved = await saveReport(base, '# Report\n\nHello');
  assert.equal(saved.ok, true);
  assert.equal(path.dirname(saved.path), reportsDirectory(base));
  assert.equal(path.dirname(saved.path), path.join(base, 'Husk', 'reports'));
  assert.equal(await fs.readFile(saved.path, 'utf8'), '# Report\n\nHello');
});
