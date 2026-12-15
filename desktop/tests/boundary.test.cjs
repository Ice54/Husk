const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const srcRoot = path.join(project, 'src');
const preloadPath = path.join(project, 'electron', 'preload.cjs');
const mainPath = path.join(project, 'electron', 'main.cjs');
const apiPath = path.join(srcRoot, 'lib', 'husk-api.ts');
const typesPath = path.join(srcRoot, 'types', 'husk.d.ts');

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

function preloadMethods() {
  const text = fs.readFileSync(preloadPath, 'utf8');
  const methods = new Set();
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s{2}(\w+)\s*[:(]/.exec(line);
    if (match) methods.add(match[1]);
  }
  return methods;
}

function declaredWindowMethods() {
  const text = fs.readFileSync(typesPath, 'utf8');
  const block = text.slice(text.indexOf('husk: {'));
  const methods = new Set();
  for (const match of block.matchAll(/^\s{6}(\w+)\s*\(/gm)) methods.add(match[1]);
  return methods;
}

test('renderer source never imports Node, Electron, or native APIs', () => {
  const forbidden = /(?:\bfrom\s+|\brequire\s*\(\s*)['"](?:node:|electron(?:\/|['"])|fs|path|os|child_process|worker_threads|crypto|net|http|https|stream|zlib)/;
  const forbiddenCalls = /\b(?:ipcRenderer|contextBridge|process\.|__dirname|__filename|window\.require|window\.electron)\b/;
  for (const file of walk(srcRoot).filter((name) => /\.(ts|tsx|js|jsx)$/.test(name))) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, forbidden, `Forbidden Node/Electron import in ${path.relative(project, file)}`);
    assert.doesNotMatch(text, forbiddenCalls, `Forbidden backend API use in ${path.relative(project, file)}`);
  }
});

test('preload API, husk.d.ts declarations, and husk-api adapter stay in sync', () => {
  const preload = preloadMethods();
  const declared = declaredWindowMethods();
  const api = fs.readFileSync(apiPath, 'utf8');
  const used = new Set();
  for (const match of api.matchAll(/window\.husk\.(\w+)/g)) used.add(match[1]);

  assert.ok(preload.size > 20, 'preload methods should be detected');
  for (const name of preload) assert.ok(declared.has(name), `husk.d.ts is missing window.husk.${name}`);
  for (const name of declared) assert.ok(preload.has(name), `preload is missing ${name} declared in husk.d.ts`);
  for (const name of used) {
    assert.ok(preload.has(name), `husk-api.ts calls window.husk.${name} which preload does not expose`);
    assert.ok(declared.has(name), `husk-api.ts calls window.husk.${name} which husk.d.ts does not declare`);
  }
});

test('every ipcRenderer channel exposed by preload has a main handler', () => {
  const preload = fs.readFileSync(preloadPath, 'utf8');
  const main = fs.readFileSync(mainPath, 'utf8');
  const channels = new Set();
  for (const match of preload.matchAll(/ipcRenderer\.invoke\(\s*'([^']+)'/g)) channels.add(match[1]);
  assert.ok(channels.size > 20, 'IPC channels should be detected');
  for (const channel of channels) {
    assert.ok(main.includes(`ipcMain.handle('${channel}'`), `No ipcMain.handle for ${channel}`);
  }
  assert.ok(main.includes("Menu.setApplicationMenu(null)"), 'default Electron menu must be removed');
  assert.ok(main.includes('frame: false'), 'window must be frameless (style B)');
});
