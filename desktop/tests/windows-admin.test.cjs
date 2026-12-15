const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { isElevated, quote, restartCommand, restartElevated } = require('../electron/services/windows-admin.cjs');

function fakeChild() {
  const child = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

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
  assert.match(command.args.join(' '), /Start-Process -FilePath 'C:\\Program Files\\Husk\\Husk\.exe' -Verb RunAs/);
  assert.match(command.args.join(' '), /exit 0/);
  assert.doesNotMatch(command.args.join(' '), /ArgumentList/);
});

test('restartCommand passes the project folder in dev mode', () => {
  const command = restartCommand('C:\\Husk\\node_modules\\electron\\dist\\electron.exe', ['C:\\Husk\\desktop']);
  const script = command.args[command.args.length - 1];
  assert.match(script, /-ArgumentList @\('C:\\Husk\\desktop'\)/);
});

test('restartElevated resolves only after the helper process exits successfully', async () => {
  const child = fakeChild();
  let resolved = false;
  const promise = restartElevated({ execPath: 'C:\\Husk\\Husk.exe', spawnImpl: () => child }).then((result) => { resolved = true; return result; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(resolved, false, 'must wait for UAC / PowerShell to finish');
  child.emit('close', 0);
  assert.deepEqual(await promise, { ok: true, error: '' });
});

test('restartElevated reports UAC cancellation without quitting', async () => {
  const child = fakeChild();
  const promise = restartElevated({ execPath: 'C:\\Husk\\Husk.exe', spawnImpl: () => child });
  child.stderr.emit('data', 'The operation was canceled by the user.');
  child.emit('close', 1);
  const result = await promise;
  assert.equal(result.ok, false);
  assert.match(result.error, /canceled/i);
});

test('restartElevated handles spawn errors and missing executable', async () => {
  const missing = await restartElevated({ execPath: '' });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /locate/i);

  const thrown = await restartElevated({ execPath: 'C:\\Husk\\Husk.exe', spawnImpl: () => { throw new Error('spawn failed'); } });
  assert.equal(thrown.ok, false);
  assert.match(thrown.error, /spawn failed/);

  const child = fakeChild();
  const promise = restartElevated({ execPath: 'C:\\Husk\\Husk.exe', spawnImpl: () => child });
  child.emit('error', new Error('powershell missing'));
  const result = await promise;
  assert.equal(result.ok, false);
  assert.match(result.error, /powershell missing/);
});
