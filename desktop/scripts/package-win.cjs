const fs = require('node:fs/promises');
const path = require('node:path');

async function main() {
  if (process.platform !== 'win32') throw new Error('The portable Electron package must be assembled on Windows.');
  const project = path.resolve(__dirname, '..');
  const electronDist = path.join(project, 'node_modules', 'electron', 'dist');
  const releaseRoot = path.join(project, 'release');
  const packageJson = require(path.join(project, 'package.json'));
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
  const output = process.env.HUSK_PORTABLE_OUT ? path.resolve(process.env.HUSK_PORTABLE_OUT) : path.join(releaseRoot, `Husk-portable-${packageJson.version}-${stamp}`);
  const appDir = path.join(output, 'resources', 'app');

  try { await fs.access(output); throw new Error(`${output} already exists; choose a fresh HUSK_PORTABLE_OUT path.`); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await fs.mkdir(releaseRoot, { recursive: true });
  await fs.cp(electronDist, output, { recursive: true });
  await fs.rename(path.join(output, 'electron.exe'), path.join(output, 'Husk.exe'));
  await fs.mkdir(appDir, { recursive: true });
  await fs.cp(path.join(project, 'electron'), path.join(appDir, 'electron'), { recursive: true });
  await fs.cp(path.join(project, 'out'), path.join(appDir, 'out'), { recursive: true });
  await fs.writeFile(path.join(appDir, 'package.json'), JSON.stringify({
    name: 'husk',
    productName: 'Husk',
    version: packageJson.version,
    main: 'electron/main.cjs',
  }, null, 2));
  console.log(`Portable app written to ${output}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
