const test = require('node:test');
const assert = require('node:assert/strict');
const { isElevated, quote, restartCommand } = require('../electron/services/windows-admin.cjs');

test('isElevated is true when the probe command succeeds', async () => {
  const seen = [];
  const exec = (file, args, options, callback) => {
    seen.push({ file, args });
    callback(null, '', '');
  };
  assert.equal(await isElevated({ exec }), true);
  assert.deepEqual(seen[0], { file: 'net', args: ['session'] });
});

test('isElevated is false when the probe command fails', async () => {
  const exec = (file, args, options, callback) => callback(new Error('Access is denied.'));
  assert.equal(await isElevated({ exec }), false);
});

test('quote escapes single quotes and keeps spaces literal', () => {
  assert.equal(quote(`C:\\Program Files\\Husk's app\\Husk.exe`), `'C:\\Program Files\\Husk''s app\\Husk.exe'`);
});

test('restartCommand relaunches the packaged exe elevated', () => {
  const command = restartCommand('C:\\Program Files\\Husk\\Husk.exe');
  assert.equal(command.file, 'powershell.exe');
  assert.match(command.args.join(' '), /Start-Process -FilePath 'C:\\Program Files\\Husk\\Husk\.exe' -Verb RunAs$/);
  assert.doesNotMatch(command.args.join(' '), /ArgumentList/);
});

test('restartCommand passes the project folder in dev mode', () => {
  const command = restartCommand('C:\\Husk\\node_modules\\electron\\dist\\electron.exe', ['C:\\Husk\\desktop']);
  const script = command.args[command.args.length - 1];
  assert.match(script, /-ArgumentList @\('C:\\Husk\\desktop'\)/);
});
