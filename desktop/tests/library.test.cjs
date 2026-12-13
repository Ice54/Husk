const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { scanEmulators } = require('../electron/services/emulators.cjs');
const { scanRoms } = require('../electron/services/roms.cjs');
const { scanClips, loadClipFiles } = require('../electron/services/clips.cjs');
const { createArtStore } = require('../electron/services/art.cjs');

async function makeBase(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-node-library-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const paths = {
    profile: path.join(base, 'Profile'),
    roaming: path.join(base, 'Roaming'),
    local: path.join(base, 'Local'),
    documents: path.join(base, 'Documents'),
    publicDocuments: path.join(base, 'Public', 'Documents'),
    programData: path.join(base, 'ProgramData'),
  };
  await Promise.all(Object.values(paths).map((folder) => fs.mkdir(folder, { recursive: true })));
  const drive = path.join(base, 'Drive');
  await fs.mkdir(drive, { recursive: true });
  return { base, paths, drive };
}

test('scanEmulators finds program folders and AppData settings', async (t) => {
  const { paths, drive } = await makeBase(t);
  const program = path.join(drive, 'Emulators', 'Dolphin');
  await fs.mkdir(program, { recursive: true });
  await fs.writeFile(path.join(program, 'dolphin.exe'), 'exe');
  await fs.writeFile(path.join(program, 'portable.txt'), 'portable');
  const data = path.join(paths.roaming, 'Dolphin Emulator');
  await fs.mkdir(path.join(data, 'Config'), { recursive: true });
  await fs.mkdir(path.join(data, 'Cache'), { recursive: true });
  await fs.writeFile(path.join(data, 'Config', 'Dolphin.ini'), 'config');
  await fs.writeFile(path.join(data, 'Cache', 'shader.bin'), 'cache');

  const emulators = await scanEmulators({ drives: [drive], paths });
  const dolphin = emulators.find((entry) => entry.name === 'Dolphin');
  assert.ok(dolphin);
  assert.equal(dolphin.exe, path.join(program, 'dolphin.exe'));
  assert.equal(dolphin.comps.length, 2);
  assert.equal(dolphin.comps[0].label, 'Program folder (portable settings, firmware, saves)');
  assert.equal(dolphin.comps[1].folder, data);
  assert.ok(dolphin.comps[1].size > 0);
});

test('scanRoms identifies systems, franchises, saves, and cue tracks', async (t) => {
  const { drive } = await makeBase(t);
  const gbaDir = path.join(drive, 'ROMs', 'Game Boy Advance');
  await fs.mkdir(gbaDir, { recursive: true });
  const gba = Buffer.alloc(9 * 1024);
  gba.write('MINISH CAP', 0xA0, 'ascii');
  const gbaPath = path.join(gbaDir, 'Zelda - The Minish Cap (USA).gba');
  await fs.writeFile(gbaPath, gba);
  await fs.writeFile(path.join(gbaDir, 'Zelda - The Minish Cap (USA).sav'), 'save');

  const psDir = path.join(drive, 'ROMs', 'PlayStation');
  await fs.mkdir(psDir, { recursive: true });
  await fs.writeFile(path.join(psDir, 'Crash Bandicoot.bin'), Buffer.alloc(9 * 1024));
  const cueText = 'FILE "Crash Bandicoot.bin" BINARY\n' + ' '.repeat(9 * 1024);
  await fs.writeFile(path.join(psDir, 'Crash Bandicoot.cue'), cueText);

  const roms = await scanRoms({ drives: [drive] });
  const zelda = roms.find((rom) => rom.title === 'Zelda - The Minish Cap');
  assert.ok(zelda);
  assert.equal(zelda.system.id, 'gba');
  assert.equal(zelda.headerTitle, 'MINISH CAP');
  assert.equal(zelda.franchise, 'Zelda');
  assert.equal(zelda.saves.length, 1);
  assert.ok(zelda.totalSize > zelda.size);

  const crash = roms.find((rom) => rom.title === 'Crash Bandicoot');
  assert.ok(crash);
  assert.equal(crash.system.id, 'ps1');
  assert.equal(crash.parts.length, 1);
  assert.ok(crash.parts[0].endsWith('Crash Bandicoot.bin'));
  assert.equal(roms.filter((rom) => rom.path.endsWith('.bin')).length, 0);
});

test('scanClips groups recordings and includes matching audio sidecars', async (t) => {
  const { base, paths } = await makeBase(t);
  const folder = path.join(base, 'My Clips');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'Boss Fight.mp4'), 'video');
  await fs.writeFile(path.join(folder, 'Boss Fight_mic.m4a'), 'microphone');
  await fs.writeFile(path.join(folder, 'Boss Fight_unrelated.txt'), 'not audio');
  await fs.writeFile(path.join(folder, 'Screenshot.png'), 'png');

  const groups = await scanClips({ paths, customFolders: [folder] });
  const group = groups.find((entry) => entry.folder === folder);
  assert.ok(group);
  assert.equal(group.name, 'My Clips');
  assert.equal(group.videos, 1);
  assert.equal(group.images, 1);
  assert.ok(group.size > 10);

  const files = await loadClipFiles(folder);
  assert.equal(files.length, 2);
  assert.deepEqual(files.find((file) => file.isVideo).audioTracks, [path.join(folder, 'Boss Fight_mic.m4a')]);
});

test('art store caches downloads and remembers misses', async (t) => {
  const { base } = await makeBase(t);
  const directory = path.join(base, 'art');
  let requests = 0;
  const image = Buffer.alloc(2000, 1);
  const store = createArtStore({
    directory,
    fetchImpl: async () => {
      requests++;
      return { ok: true, headers: new Map([['content-type', 'image/jpeg']]), arrayBuffer: async () => image };
    },
  });

  const first = await store.get({ type: 'steam', id: '440' });
  assert.ok(first.startsWith('data:image/jpeg;base64,'));
  const second = await store.get({ type: 'steam', id: '440' });
  assert.equal(second, first);
  assert.equal(requests, 1);
  assert.ok(await fs.stat(path.join(directory, `${require('node:crypto').createHash('sha1').update('steam|440').digest('hex')}.img`)));
});

test('art store uses the icon adapter without the network', async (t) => {
  const { base } = await makeBase(t);
  const store = createArtStore({ directory: path.join(base, 'art'), getIcon: async () => Buffer.from('icon-bytes') });
  const value = await store.get({ type: 'icon', file: 'C:\\Emulators\\dolphin.exe' });
  assert.ok(value.startsWith('data:image/png;base64,'));
});
