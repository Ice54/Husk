const { spawn } = require('node:child_process');
const path = require('node:path');
const project = path.resolve(__dirname, '..');
const nextCli = path.join(project, 'node_modules', 'next', 'dist', 'bin', 'next');
const electronExe = require('electron');

let nextProcess;
let electronProcess;
let stopping = false;

function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitForNext(url, child) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Next.js exited early (${child.exitCode}).`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { }
    await wait(500);
  }
  throw new Error('Timed out waiting for Next.js development server.');
}

function stop() {
  if (stopping) return;
  stopping = true;
  if (electronProcess && electronProcess.exitCode === null) electronProcess.kill();
  if (nextProcess && nextProcess.exitCode === null) nextProcess.kill();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

(async function main() {
  nextProcess = spawn(process.execPath, [nextCli, 'dev', '--port', '3210'], { cwd: project, stdio: 'inherit', env: process.env });
  nextProcess.on('exit', (code) => { if (!stopping) { stop(); process.exitCode = code || 1; } });
  await waitForNext('http://localhost:3210', nextProcess);
  electronProcess = spawn(electronExe, ['.'], {
    cwd: project,
    stdio: 'inherit',
    env: { ...process.env, HUSK_DEV_SERVER_URL: 'http://localhost:3210' },
  });
  electronProcess.on('exit', (code) => { stop(); process.exitCode = code || 0; });
})().catch((error) => {
  console.error(error);
  stop();
  process.exitCode = 1;
});
