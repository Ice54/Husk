const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const releaseRoot = path.join(project, 'release');
const portable = path.join(releaseRoot, 'portable');

function findIscc() {
  const candidates = [
    process.env.ISCC,
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 7\\ISCC.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Inno Setup 7', 'ISCC.exe') : '',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  try {
    const result = require('node:child_process').spawnSync('iscc', [], { stdio: 'ignore' });
    if (result.status === 0) return 'iscc';
  } catch {
    throw new Error('iscc.exe not found. Install Inno Setup 6 or 7.');
  }
  throw new Error('iscc.exe not found. Install Inno Setup 6 or 7.');
}

async function main() {
  // Always rebuild the static renderer before packaging so the installer can
  // never ship a stale desktop/out bundle.
  console.log('Building Next.js renderer…');
  await execFileSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], {
    cwd: project,
    stdio: 'inherit',
  });
  if (!fs.existsSync(path.join(project, 'out', 'index.html'))) {
    throw new Error('Next.js build did not produce desktop/out/index.html');
  }

  // Package the portable Electron build into a fixed folder for the installer.
  await fsp.rm(portable, { recursive: true, force: true });
  await fsp.rm(path.join(releaseRoot, 'Husk-Setup.exe'), { force: true });
  await execFileSync(process.execPath, [path.join(project, 'scripts', 'package-win.cjs')], {
    cwd: project,
    stdio: 'inherit',
    env: Object.assign({}, process.env, { HUSK_PORTABLE_OUT: portable }),
  });
  if (!fs.existsSync(portable)) throw new Error(`Portable package missing at ${portable}`);

  const version = require(path.join(project, 'package.json')).version;
  const iscc = findIscc();
  const isccArgs = [path.join(project, 'installer', 'Husk.iss'), '/DAppVersion=' + version];
  const signToolName = String(process.env.HUSK_SIGNTOOL_NAME || '').trim();
  const signToolCommand = String(process.env.HUSK_SIGNTOOL_COMMAND || '').trim();
  if (signToolName && signToolCommand) {
    isccArgs.push(`/S${signToolName}=${signToolCommand}`, `/DSignToolName=${signToolName}`);
    console.log(`Signing installer with Inno SignTool "${signToolName}".`);
  } else {
    console.log('No HUSK_SIGNTOOL_NAME/HUSK_SIGNTOOL_COMMAND set; building an unsigned installer.');
  }
  await execFileSync(iscc, isccArgs, {
    stdio: 'inherit',
  });
  console.log(`Installer written to ${path.join(releaseRoot, 'Husk-Setup.exe')}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
