const fs = require('node:fs/promises');
const path = require('node:path');
const ResEdit = require('resedit');

function toFourPartVersion(version) {
  const parts = String(version || '0.0.0')
    .split('-')[0]
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
  while (parts.length < 4) parts.push(0);
  return parts.slice(0, 4).join('.');
}

async function stampExecutable(exePath, version) {
  const iconPath = path.join(__dirname, '..', 'electron', 'assets', 'icon.ico');
  const buffer = await fs.readFile(exePath);
  const executable = ResEdit.NtExecutable.from(buffer);
  const resources = ResEdit.NtExecutableResource.from(executable);
  const versionInfoList = ResEdit.Resource.VersionInfo.fromEntries(resources.entries);
  const info = versionInfoList.length > 0 ? versionInfoList[0] : ResEdit.Resource.VersionInfo.createEmpty();
  const languages = info.getAllLanguagesForStringValues();
  const lang = languages.length > 0 ? languages[0] : { lang: 0x0409, codepage: 1200 };
  const numericVersion = toFourPartVersion(version);
  info.setStringValues(lang, {
    CompanyName: 'Ice54',
    FileDescription: 'Husk - Game, save, emulator, ROM, and clip backup',
    FileVersion: String(version),
    InternalName: 'Husk',
    LegalCopyright: 'Copyright © 2026 Ice54',
    OriginalFilename: 'Husk.exe',
    ProductName: 'Husk',
    ProductVersion: String(version),
  });
  info.setFileVersion(numericVersion);
  info.setProductVersion(numericVersion);
  info.setStringValues(lang, { FileVersion: String(version), ProductVersion: String(version) });
  info.outputToResourceEntries(resources.entries);
  const iconFile = ResEdit.Data.IconFile.from(await fs.readFile(iconPath));
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    1,
    Number(lang.lang) || 0x0409,
    iconFile.icons.map((icon) => icon.data)
  );
  resources.outputResource(executable);
  await fs.writeFile(exePath, Buffer.from(executable.generate()));
}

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
  const huskExe = path.join(output, 'Husk.exe');
  await fs.rename(path.join(output, 'electron.exe'), huskExe);
  await stampExecutable(huskExe, packageJson.version);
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
