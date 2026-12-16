const fs = require('node:fs/promises');
const path = require('node:path');
const { safeName, copyTree, CancelledError } = require('./backup.cjs');
const { listItemVersions, HISTORY_DIR, isHistoryVersion, readManifest } = require('./retention.cjs');

// Port of RunRestore / RestoreGame / RestoreSaves / RestoreEmulator / RestoreRoms, extended with a
// dry-run restore plan, per-component selection, per-component version overrides, structured
// results, and safety copies for every target that would be replaced.

const kindNames = { pcgame: 'PC games', emulator: 'Emulators', roms: 'ROMs', clips: 'Clips' };
const SAFETY_DIR_NAME = 'Husk Restore Safety';

function normalize(value) {
  return path.resolve(String(value || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function isUnder(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

function isSameOrUnder(child, parent) {
  return normalize(child) === normalize(parent) || isUnder(child, parent);
}

// Manifest paths must stay inside the backup folder.
function safeRelative(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)) return null;
  const full = path.resolve(root, relative);
  return isUnder(full, root) ? full : null;
}

// U.ExpandEnvironmentVariables / Environment.ExpandEnvironmentVariables equivalent.
function expandStored(value) {
  return String(value || '').replace(/%([^%]+)%/g, (all, name) => {
    const key = String(name);
    const found = process.env[key] !== undefined ? process.env[key]
      : process.env[key.toUpperCase()] !== undefined ? process.env[key.toUpperCase()]
        : process.env[key.toLowerCase()];
    return found === undefined ? all : found;
  });
}

async function pathExists(target) {
  try { return await fs.stat(target); } catch { return null; }
}

async function isDirectory(target) {
  const stat = await pathExists(target);
  return !!stat && stat.isDirectory();
}

async function isFile(target) {
  const stat = await pathExists(target);
  return !!stat && stat.isFile();
}

async function driveAvailable(target) {
  const root = path.parse(path.resolve(target)).root;
  if (!root) return false;
  return isDirectory(root);
}

async function hasAnyFile(directory) {
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try { entries = await fs.readdir(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.isFile()) return true;
      if (entry.isDirectory()) stack.push(path.join(current, entry.name));
    }
  }
  return false;
}

function itemRootFor(directory) {
  const resolved = path.resolve(directory);
  if (path.basename(path.dirname(resolved)).toLowerCase() === HISTORY_DIR) {
    return path.dirname(path.dirname(resolved));
  }
  return resolved;
}

function formatVersionId(manifest, directory) {
  if (manifest.versionId) return String(manifest.versionId);
  if (path.basename(path.dirname(directory)).toLowerCase() === HISTORY_DIR) return path.basename(directory);
  return 'latest';
}

async function readBackupDetail(directory) {
  if (typeof directory !== 'string' || !directory.trim()) throw new Error('Invalid backup path.');
  const root = path.resolve(directory.trim());
  let manifest;
  try {
    let text = await fs.readFile(path.join(root, 'manifest.json'), 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    manifest = JSON.parse(text);
  } catch { throw new Error('This folder does not contain a valid Husk/GameVault manifest.'); }
  if (!manifest || (manifest.tool !== 'Husk' && manifest.tool !== 'GameVault')) {
    throw new Error('This folder does not contain a valid Husk/GameVault manifest.');
  }
  const kind = manifest.kind || 'pcgame';
  const saves = (Array.isArray(manifest.saves) ? manifest.saves : [])
    .filter((save) => save && typeof save === 'object' && typeof save.dir === 'string')
    .map((save) => ({
      dir: String(save.dir),
      stored: typeof save.stored === 'string' ? save.stored : '',
      size: Number(save.size) || 0,
      label: String(save.label || ''),
      program: String(save.dir).toLowerCase() === 'program' || String(save.label || '').toLowerCase().startsWith('program'),
    }));
  const files = (Array.isArray(manifest.files) ? manifest.files : [])
    .filter((file) => file && typeof file === 'object' && typeof file.file === 'string')
    .map((file) => ({
      file: String(file.file),
      original: typeof file.original === 'string' ? file.original : '',
      title: String(file.title || ''),
      franchise: String(file.franchise || ''),
      system: String(file.system || ''),
      size: Number(file.size) || 0,
      isSave: file.isSave === true,
    }));
  const size = (manifest.hasGame ? Number(manifest.gameSize || 0) : 0)
    + saves.reduce((sum, item) => sum + item.size, 0)
    + files.reduce((sum, item) => sum + item.size, 0);
  const isHistory = path.basename(path.dirname(root)).toLowerCase() === HISTORY_DIR;
  return {
    directory: root,
    itemRoot: itemRootFor(root),
    versionId: formatVersionId(manifest, root),
    versionDate: String(manifest.versionDate || ''),
    archivedAt: String(manifest.archivedAt || ''),
    pinned: manifest.pinned === true,
    latest: !isHistory,
    name: String(manifest.name || path.basename(root)),
    kind,
    kindName: kindNames[kind] || kind,
    provider: String(manifest.provider || ''),
    date: String(manifest.date || ''),
    complete: manifest.complete !== false,
    size,
    hasGame: manifest.hasGame === true,
    gameSize: Number(manifest.gameSize) || 0,
    installPath: String(manifest.installPath || ''),
    installFolder: String(manifest.installFolder || ''),
    steamAppsDir: String(manifest.steamAppsDir || ''),
    steamRoot: String(manifest.steamRoot || ''),
    launcherFile: String(manifest.launcherFile || ''),
    saves,
    files,
  };
}

function componentCatalog(detail) {
  const components = [];
  if (detail.kind === 'emulator') {
    for (const save of detail.saves) {
      components.push({
        id: `data:${save.dir}`,
        label: save.program ? 'Program files' : (save.label || 'Settings, saves & firmware'),
        category: save.program ? 'primary' : 'data',
        sourceRelative: save.dir,
        kind: 'directory',
        size: save.size,
        save,
      });
    }
    return components;
  }
  if (detail.kind === 'roms') {
    const primary = detail.files.filter((file) => !file.isSave);
    const saves = detail.files.filter((file) => file.isSave);
    if (primary.length > 0) {
      components.push({
        id: 'primary',
        label: 'ROM files',
        category: 'primary',
        files: primary,
        kind: 'files',
        size: primary.reduce((sum, file) => sum + file.size, 0),
      });
    }
    if (saves.length > 0) {
      components.push({
        id: 'saves',
        label: 'ROM save files',
        category: 'data',
        files: saves,
        kind: 'files',
        size: saves.reduce((sum, file) => sum + file.size, 0),
      });
    }
    return components;
  }
  if (detail.kind === 'clips') {
    for (const save of detail.saves) {
      components.push({
        id: `files:${save.dir}`,
        label: save.label || 'Clips and screenshots',
        category: 'data',
        sourceRelative: save.dir,
        kind: 'directory',
        size: save.size,
        save,
      });
    }
    return components;
  }
  // PC game (and unknown legacy kinds treated like games).
  if (detail.hasGame) {
    components.push({
      id: 'game',
      label: 'Game files',
      category: 'primary',
      sourceRelative: 'game',
      kind: 'directory',
      size: detail.gameSize,
    });
  }
  if (detail.launcherFile && (detail.provider === 'Steam' || detail.provider === 'Epic')) {
    components.push({
      id: 'launcher',
      label: detail.provider === 'Steam' ? 'Steam app manifest' : 'Epic manifest',
      category: 'primary',
      sourceRelative: path.join('launcher', detail.launcherFile),
      kind: 'launcher',
      size: 0,
    });
  }
  detail.saves.forEach((save, index) => {
    components.push({
      id: `save:${save.dir}`,
      label: save.label || `Save folder ${index + 1}`,
      category: 'data',
      sourceRelative: save.dir,
      kind: 'directory',
      size: save.size,
      save,
      saveIndex: index + 1,
    });
  });
  return components;
}

function normalizeComponentIds(value, catalog, includePrimary, includeData) {
  if (Array.isArray(value)) {
    const wanted = new Set(value.filter((entry) => typeof entry === 'string').slice(0, 500));
    return catalog.filter((component) => wanted.has(component.id)).map((component) => component.id);
  }
  return catalog.filter((component) => (component.category === 'primary' ? includePrimary : includeData)).map((component) => component.id);
}

function steamLibraryDir(customDir, provider) {
  const base = String(customDir).replace(/[\\/]+$/, '');
  if (path.basename(base).toLowerCase() === 'steamapps') return base;
  return path.join(base, 'steamapps');
}

function timestamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function normalizeRestoreOptions(options) {
  const input = options && typeof options === 'object' ? options : {};
  const includePrimary = input.includePrimary !== false;
  const includeData = input.includeData !== false;
  const custom = input.custom === true;
  const customDir = String(input.customDir || '').trim();
  if (custom) {
    if (!customDir) throw new Error('Pick the folder to restore into, or choose "Put everything back where it was".');
    if (!path.isAbsolute(customDir)) throw new Error('The restore folder must be an absolute path.');
  }
  const documents = String(input.documents || '').trim() || path.join(process.env.USERPROFILE || '', 'Documents');
  const safety = input.safety === true;
  let safetyRoot = String(input.safetyRoot || '').trim();
  if (safety && !safetyRoot) safetyRoot = path.join(documents, SAFETY_DIR_NAME, timestamp());
  const conflictMode = input.conflictMode === 'replace' ? 'replace' : 'merge';
  const currentSteam = String(input.currentSteam || '').trim();
  const clipCustom = input.clipCustom === true;
  const deleteAfterRestore = input.deleteAfterRestore === true;

  let rawSelections = [];
  if (Array.isArray(input.selections) && input.selections.length > 0) {
    rawSelections = input.selections.slice(0, 500).map((entry, index) => {
      const source = entry && typeof entry === 'object' ? entry : {};
      const rootText = String(source.root || source.directory || '').trim();
      if (!rootText) throw new Error(`Restore selection ${index + 1} has no backup folder.`);
      const directory = path.resolve(rootText);
      const itemRoot = itemRootFor(directory);
      const versionText = String(source.version || directory).trim();
      const version = path.resolve(versionText);
      const overrides = {};
      if (source.versionOverrides && typeof source.versionOverrides === 'object' && !Array.isArray(source.versionOverrides)) {
        for (const [id, value] of Object.entries(source.versionOverrides).slice(0, 200)) {
          if (typeof id !== 'string' || !id || typeof value !== 'string' || !value.trim()) continue;
          overrides[id] = path.resolve(value.trim());
        }
      }
      return {
        root: itemRoot,
        version,
        components: Array.isArray(source.components) ? source.components.filter((value) => typeof value === 'string').slice(0, 500) : null,
        versionOverrides: overrides,
        includePrimary: source.includePrimary !== false,
        includeData: source.includeData !== false,
        customDir: typeof source.customDir === 'string' && source.customDir.trim() ? path.resolve(source.customDir.trim()) : customDir,
      };
    });
  } else {
    const directories = Array.isArray(input.directories) ? input.directories : [];
    rawSelections = directories.slice(0, 500)
      .filter((directory) => typeof directory === 'string' && directory.trim())
      .map((directory) => {
        const resolved = path.resolve(directory.trim());
        return {
          root: itemRootFor(resolved),
          version: resolved,
          components: null,
          versionOverrides: {},
          includePrimary,
          includeData,
          customDir,
        };
      });
  }
  if (rawSelections.length === 0) throw new Error('Select at least one backup to restore.');

  for (const selection of rawSelections) {
    if (!isSameOrUnder(selection.version, selection.root)) {
      throw new Error('The chosen backup version does not belong to that backup item.');
    }
    for (const override of Object.values(selection.versionOverrides)) {
      if (!isSameOrUnder(override, selection.root)) {
        throw new Error('A version override does not belong to the same backup item.');
      }
    }
  }

  return {
    selections: rawSelections,
    custom,
    customDir,
    includePrimary,
    includeData,
    safety,
    safetyRoot: safety ? safetyRoot : '',
    documents,
    currentSteam,
    clipCustom,
    conflictMode,
    deleteAfterRestore,
  };
}

async function resolveTargets(itemRoot, detail, component, normalized, selection) {
  const actions = [];
  const push = (action) => actions.push(action);
  if (detail.kind === 'emulator') {
    const save = component.save;
    let destination = expandStored(save.stored);
    if (!destination) return { actions, blockedReason: 'This backup entry has no original location.' };
    if (save.program && normalized.custom) destination = path.join(selection.customDir || normalized.customDir, safeName(detail.name));
    if (!(await driveAvailable(destination))) return { actions, blockedReason: `Drive for ${destination} is not available.` };
    if (isSameOrUnder(destination, itemRoot)) return { actions, blockedReason: 'Refusing to restore into the backup folder itself.' };
    push({
      target: destination,
      targetKind: 'directory',
      sourceRelative: save.dir,
      bytes: save.size,
      safetyIndex: save.dir.toLowerCase() === 'program' ? 'program' : save.dir.replace(/[^a-z0-9_-]/gi, '_'),
    });
    return { actions };
  }

  if (detail.kind === 'roms') {
    for (const record of component.files || []) {
      let destination;
      const customDir = selection.customDir || normalized.customDir;
      if (normalized.custom) {
        const safe = safeRelative(customDir, path.join(safeName(record.system || detail.name), record.file));
        if (!safe) return { actions, blockedReason: `Unsafe ROM restore path: ${record.file}` };
        destination = safe;
      } else {
        destination = expandStored(record.original);
        if (!destination || !(await driveAvailable(destination))) {
          destination = path.join(normalized.documents, 'Husk ROMs', safeName(record.system || detail.name), record.file);
        }
      }
      if (!destination || !path.isAbsolute(destination) || isSameOrUnder(destination, itemRoot)) {
        return { actions, blockedReason: `Refusing to restore ${record.file} into the backup folder.` };
      }
      push({
        target: destination,
        targetKind: 'file',
        sourceRelative: record.file,
        bytes: record.size,
        safetyIndex: `rom-${actions.length + 1}`,
      });
    }
    return { actions };
  }

  if (detail.kind === 'clips') {
    const save = component.save;
    let destination;
    if (normalized.custom && (normalized.clipCustom || selection.clipCustom)) {
      const customDir = selection.customDir || normalized.customDir;
      destination = path.join(customDir, safeName(detail.name));
    } else {
      destination = expandStored(save.stored);
      if (!destination) return { actions, blockedReason: 'This backup entry has no original location.' };
      if (!(await driveAvailable(destination))) return { actions, blockedReason: `Drive for ${destination} is not available.` };
    }
    if (isSameOrUnder(destination, itemRoot)) return { actions, blockedReason: 'Refusing to restore into the backup folder itself.' };
    push({
      target: destination,
      targetKind: 'directory',
      sourceRelative: save.dir,
      bytes: save.size,
      safetyIndex: 'clips',
    });
    return { actions };
  }

  // PC game
  if (component.id === 'game') {
    const folder = detail.installFolder || safeName(detail.name);
    let target;
    let steamApps = '';
    if (!normalized.custom) {
      target = expandStored(detail.installPath);
      if (!target) return { actions, blockedReason: 'This backup does not record the original install folder.' };
      if (!(await driveAvailable(target))) {
        return { actions, blockedReason: `Original drive ${path.parse(target).root} is not connected. Connect it, or restore to "Another folder".` };
      }
      steamApps = detail.steamAppsDir;
    } else if (detail.provider === 'Steam') {
      steamApps = steamLibraryDir(selection.customDir || normalized.customDir);
      target = path.join(steamApps, 'common', folder);
      if (normalized.custom) push({ note: `steamlib:${steamApps}` });
    } else {
      target = path.join(selection.customDir || normalized.customDir, folder);
    }
    if (isSameOrUnder(target, itemRoot)) return { actions, blockedReason: 'Refusing to restore a game into its own backup folder.' };
    push({
      target,
      targetKind: 'directory',
      sourceRelative: 'game',
      bytes: detail.gameSize,
      safetyIndex: 'game',
      meta: { steamApps, installTarget: target },
    });
    return { actions };
  }

  if (component.id === 'launcher') {
    const sourceRelative = path.join('launcher', detail.launcherFile);
    if (detail.provider === 'Steam') {
      const steamApps = normalized.custom ? steamLibraryDir(selection.customDir || normalized.customDir) : detail.steamAppsDir;
      if (!steamApps) return { actions, blockedReason: 'This backup does not record the Steam library folder.' };
      const target = path.join(steamApps, detail.launcherFile);
      push({ target, targetKind: 'launcher', sourceRelative, bytes: 0, safetyIndex: 'launcher' });
      return { actions };
    }
    if (detail.provider === 'Epic') {
      const programData = process.env.ProgramData || 'C:\\ProgramData';
      const directory = path.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
      let newInstall = expandStored(detail.installPath);
      if (normalized.custom) {
        const folder = detail.installFolder || safeName(detail.name);
        newInstall = path.join(selection.customDir || normalized.customDir, folder);
      }
      push({
        target: path.join(directory, path.basename(detail.launcherFile)),
        targetKind: 'manifest',
        sourceRelative,
        bytes: 0,
        safetyIndex: 'launcher',
        meta: { rewriteEpic: true, oldInstall: expandStored(detail.installPath), newInstall },
      });
      return { actions };
    }
    return { actions, blockedReason: 'This launcher manifest is not supported by automatic restore.' };
  }

  if (String(component.id).startsWith('save:')) {
    const save = component.save;
    let destination = expandStored(save.stored);
    if (!destination) return { actions, blockedReason: 'This backup save entry has no original location.' };
    if (detail.steamRoot && normalized.currentSteam && isSameOrUnder(destination, detail.steamRoot)) {
      const relative = path.relative(path.resolve(detail.steamRoot), path.resolve(destination));
      destination = path.join(normalized.currentSteam, relative);
    }
    if (!(await driveAvailable(destination))) return { actions, blockedReason: `Drive for ${destination} is not available.` };
    if (isSameOrUnder(destination, itemRoot)) return { actions, blockedReason: 'Refusing to restore save data into the backup folder itself.' };
    push({
      target: destination,
      targetKind: 'directory',
      sourceRelative: save.dir,
      bytes: save.size,
      safetyIndex: String(component.saveIndex || save.dir.replace(/[^a-z0-9_-]/gi, '_')),
    });
    return { actions };
  }

  return { actions, blockedReason: 'Unsupported restore component.' };
}

async function buildRestorePlan(options) {
  const normalized = normalizeRestoreOptions(options);
  const items = [];
  const warnings = [];
  const totals = { items: 0, components: 0, bytes: 0, conflicts: 0, blocked: 0, safetyCopies: 0 };
  const detailCache = new Map();
  async function detailFor(directory) {
    const key = path.resolve(directory).toLowerCase();
    if (!detailCache.has(key)) detailCache.set(key, await readBackupDetail(directory));
    return detailCache.get(key);
  }

  for (const selection of normalized.selections) {
    const primaryDetail = await detailFor(selection.version);
    let versions = [];
    try { versions = await listItemVersions(selection.root); } catch { versions = []; }
    const primaryCatalog = componentCatalog(primaryDetail);
    const catalogById = new Map(primaryCatalog.map((component) => [component.id, component]));
    // Include components present in overridden versions so a version-specific selection can refer to them.
    const overrideDetails = new Map();
    for (const [id, directory] of Object.entries(selection.versionOverrides)) {
      try {
        const overrideDetail = await detailFor(directory);
        overrideDetails.set(id, overrideDetail);
        for (const component of componentCatalog(overrideDetail)) {
          if (!catalogById.has(component.id)) catalogById.set(component.id, component);
        }
      } catch (error) {
        warnings.push(`Could not read the chosen version for ${id}: ${error.message}`);
      }
    }
    const componentIds = normalizeComponentIds(selection.components, Array.from(catalogById.values()), selection.includePrimary, selection.includeData);
    const planComponents = [];
    for (const componentId of componentIds) {
      selection.components = Array.isArray(selection.components) ? selection.components : componentIds;
      const overrideDirectory = selection.versionOverrides[componentId];
      const sourceDirectory = overrideDirectory || selection.version;
      let sourceDetail;
      try { sourceDetail = await detailFor(sourceDirectory); }
      catch (error) {
        const blockedComponent = {
          id: componentId,
          label: catalogById.get(componentId)?.label || componentId,
          category: catalogById.get(componentId)?.category || 'data',
          sourceVersionDirectory: sourceDirectory,
          sourceVersionId: '',
          sourceVersionDate: '',
          targetKind: '',
          targets: [],
          bytes: 0,
          exists: false,
          overwrite: false,
          safety: false,
          blocked: true,
          blockedReason: error.message,
        };
        planComponents.push(blockedComponent);
        totals.components++;
        totals.blocked++;
        continue;
      }
      const sourceCatalog = componentCatalog(sourceDetail);
      const sourceComponent = sourceCatalog.find((component) => component.id === componentId);
      let targets = [];
      let blockedReason = '';
      if (!sourceComponent) {
        blockedReason = 'This component is not present in the chosen version.';
      } else {
        const resolved = await resolveTargets(selection.root, sourceDetail, sourceComponent, normalized, selection);
        blockedReason = resolved.blockedReason || '';
        for (const action of resolved.actions) {
          if (action.note) { warnings.push(action.note); continue; }
          const sourcePath = safeRelative(sourceDetail.directory, action.sourceRelative);
          let sourceMissing = false;
          if (!sourcePath) blockedReason = `Unsafe path in backup manifest: ${action.sourceRelative}`;
          else if (action.targetKind === 'directory') {
            if (!(await isDirectory(sourcePath))) { sourceMissing = true; blockedReason = `Missing from backup: ${action.sourceRelative}`; }
          } else if (!(await isFile(sourcePath))) { sourceMissing = true; blockedReason = `Missing from backup: ${action.sourceRelative}`; }

          let existing = false;
          let targetExists = false;
          try { targetExists = !!(await pathExists(action.target)); } catch { targetExists = false; }
          if (targetExists) {
            if (action.targetKind === 'directory') existing = await hasAnyFile(action.target);
            else existing = await isFile(action.target);
          }
          const blocked = !!blockedReason || sourceMissing;
          announcements(action.target, blocked, targetExists);
          if (action.targetKind === 'directory' && action.target && isSameOrUnder(action.target, selection.root)) {
            blockedReason = 'Refusing to restore into the backup folder itself.';
          }
          targets.push({
            target: action.target,
            targetKind: action.targetKind,
            sourceRelative: action.sourceRelative,
            sourceDirectory: sourceDetail.directory,
            sourceVersionId: sourceDetail.versionId,
            sourceVersionDate: sourceDetail.versionDate || sourceDetail.date,
            bytes: Number(action.bytes) || 0,
            safetyIndex: action.safetyIndex || '',
            exists: targetExists,
            overwrite: existing,
            safety: normalized.safety && existing,
            blocked: blocked || !!blockedReason,
            blockedReason: blockedReason || '',
            meta: action.meta || undefined,
          });
        }
      }
      const firstTarget = targets[0];
      const componentBlocked = !!blockedReason || targets.length === 0 || targets.some((target) => target.blocked);
      const overwrite = targets.some((target) => target.overwrite);
      const bytes = targets.reduce((sum, target) => sum + target.bytes, 0);
      const planComponent = {
        id: componentId,
        label: catalogById.get(componentId)?.label || sourceComponent?.label || componentId,
        category: catalogById.get(componentId)?.category || sourceComponent?.category || 'data',
        sourceVersionId: sourceDetail.versionId,
        sourceVersionDate: sourceDetail.versionDate || sourceDetail.date,
        sourceVersionDirectory: sourceDetail.directory,
        targetKind: firstTarget?.targetKind || '',
        targets,
        bytes,
        exists: targets.some((target) => target.exists),
        overwrite,
        safety: normalized.safety && overwrite,
        blocked: componentBlocked,
        blockedReason: blockedReason || (targets.length === 0 ? 'Nothing to restore for this component.' : ''),
      };
      planComponents.push(planComponent);
      totals.components++;
      totals.bytes += bytes;
      if (overwrite) totals.conflicts++;
      if (componentBlocked) totals.blocked++;
      if (planComponent.safety) totals.safetyCopies += targets.filter((target) => target.safety).length;
    }
    items.push({
      root: selection.root,
      directory: primaryDetail.directory,
      name: primaryDetail.name,
      kind: primaryDetail.kind,
      kindName: primaryDetail.kindName,
      provider: primaryDetail.provider,
      primaryVersion: {
        id: primaryDetail.versionId,
        directory: primaryDetail.directory,
        date: primaryDetail.versionDate || primaryDetail.date,
        latest: primaryDetail.latest,
        pinned: primaryDetail.pinned,
      },
      versions,
      components: planComponents,
    });
    totals.items++;
  }

  return {
    ok: totals.blocked === 0 && totals.components > 0,
    options: normalized,
    safetyRoot: normalized.safetyRoot,
    items,
    totals,
    warnings,
  };
}

function announcements() { /* Kept as a hook point for future diagnostics; intentionally no side effects. */ }

async function planRestore(options) {
  const plan = await buildRestorePlan(options);
  return plan;
}

class RestoreContext {
  constructor(options, totalBytes) {
    this.copiedBytes = 0;
    this.copiedFiles = 0;
    this.skipped = 0;
    this.totalBytes = totalBytes;
    this.isCancelled = options.isCancelled || (() => false);
    this.checkpoint = options.checkpoint || null;
    this.onProgress = options.onProgress || (() => { });
    this.onLog = options.onLog || (() => { });
    this.lastReport = 0;
  }

  report(force) {
    const now = Date.now();
    if (!force && now - this.lastReport < 250) return;
    this.lastReport = now;
    this.onProgress({
      copiedBytes: this.copiedBytes,
      copiedFiles: this.copiedFiles,
      totalBytes: this.totalBytes,
      skipped: this.skipped,
    });
  }

  status(status) {
    this.onProgress({
      status,
      copiedBytes: this.copiedBytes,
      copiedFiles: this.copiedFiles,
      totalBytes: this.totalBytes,
      skipped: this.skipped,
    });
  }

  log(message) { this.onLog(String(message)); }

  check() {
    if (this.isCancelled()) throw new CancelledError();
  }
}

let tempCounter = 0;

async function copyFileAtomic(source, destination, context, stat) {
  await fs.mkdir(path.dirname(destination), { recursive: true });
  const temp = `${destination}.husk-restore-${process.pid}-${++tempCounter}.tmp`;
  try {
    await fs.copyFile(source, temp);
    try { await fs.utimes(temp, stat.atime, stat.mtime); } catch { }
    await fs.rename(temp, destination);
  } catch (error) {
    try { await fs.rm(temp, { force: true }); } catch { }
    throw error;
  }
  context.copiedBytes += stat.size;
  context.copiedFiles++;
  context.report();
}

async function copyTreeRestore(source, destination, context) {
  await fs.mkdir(destination, { recursive: true });
  const stack = [{ source, destination }];
  while (stack.length) {
    context.check();
    if (context.checkpoint) await context.checkpoint();
    const current = stack.pop();
    const entries = await fs.readdir(current.source, { withFileTypes: true });
    for (const entry of entries) {
      context.check();
      if (context.checkpoint) await context.checkpoint();
      if (entry.name.toLowerCase().endsWith('.gvpart')) { context.skipped++; continue; }
      const from = path.join(current.source, entry.name);
      const to = path.join(current.destination, entry.name);
      let stat;
      try { stat = await fs.lstat(from); } catch { context.skipped++; continue; }
      if (stat.isSymbolicLink()) { context.skipped++; continue; }
      if (stat.isDirectory()) {
        await fs.mkdir(to, { recursive: true });
        stack.push({ source: from, destination: to });
      } else if (stat.isFile()) {
        await copyFileAtomic(from, to, context, stat);
      }
    }
  }
}

async function copySingleRestore(source, destination, context) {
  const stat = await fs.stat(source);
  await copyFileAtomic(source, destination, context, stat);
}

function safeFolderSegment(value) {
  const cleaned = String(value || 'data').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+|\.+$/g, '').trim();
  return cleaned || 'data';
}

async function safetyDestination(safetyRoot, itemName, suggested) {
  const base = path.join(safetyRoot, safeName(itemName), safeFolderSegment(suggested));
  let candidate = base;
  let suffix = 2;
  while (true) {
    try { await fs.access(candidate); candidate = `${base}-${suffix++}`; }
    catch { return candidate; }
  }
}

async function safetyCopyTarget(context, target, targetRoot, safetyRoot, itemName, suggested) {
  const destination = await safetyDestination(safetyRoot, itemName, suggested);
  context.log(`  Saving a safety copy of current data -> ${destination}`);
  if (target.targetKind === 'directory') {
    const child = {
      isCancelled: context.isCancelled,
      checkpoint: context.checkpoint,
      skipped: 0, copiedBytes: 0, copiedFiles: 0,
      report: () => { },
      log: (message) => context.log(message),
    };
    await copyTree(targetRoot, destination, child);
  } else {
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(targetRoot, destination);
  }
  return destination;
}

async function restoreEpicManifest(context, source, target, oldInstall, newInstall) {
  try {
    await fs.mkdir(path.dirname(target), { recursive: true });
    let text = await fs.readFile(source, 'utf8');
    if (oldInstall && newInstall && normalize(oldInstall) !== normalize(newInstall)) {
      const from = String(oldInstall).replace(/[\\/]+$/, '').replace(/\\/g, '\\\\');
      const to = String(newInstall).replace(/[\\/]+$/, '').replace(/\\/g, '\\\\');
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escaped, 'gi'), () => to);
    }
    const stat = await fs.stat(source);
    await copyFileAtomic(source, target, context, { atime: stat.atime, mtime: stat.mtime, size: 0 });
    await fs.writeFile(target, text, 'utf8');
  } catch (error) {
    if (error instanceof CancelledError) throw error;
    context.log(`  Could not write the Epic manifest (${error.message}). Close the Epic launcher and try again.`);
    throw error;
  }
}

async function restoreBackups(options) {
  const plan = await buildRestorePlan(options);
  const normalized = plan.options;
  if (normalized.custom) await fs.mkdir(normalized.customDir, { recursive: true });

  const context = new RestoreContext(options, plan.totals.bytes);
  const notes = new Set();
  for (const warning of plan.warnings) {
    if (String(warning).startsWith('steamlib:')) notes.add(warning);
  }
  let ok = 0;
  const problems = [];
  const resultItems = [];
  let cancelled = false;

  for (const [itemIndex, item] of plan.items.entries()) {
    if (context.isCancelled()) { cancelled = true; break; }
    context.status(`[${itemIndex + 1}/${plan.items.length}] ${item.name}`);
    context.log(`[${itemIndex + 1}/${plan.items.length}] ${item.provider}: ${item.name}`);
    const itemResult = {
      name: item.name,
      root: item.root,
      kind: item.kind,
      kindName: item.kindName,
      ok: true,
      components: [],
    };
    for (const component of item.components) {
      if (context.isCancelled()) { cancelled = true; break; }
      const beforeBytes = context.copiedBytes;
      const beforeFiles = context.copiedFiles;
      const componentResult = {
        id: component.id,
        label: component.label,
        category: component.category,
        sourceVersionDirectory: component.sourceVersionDirectory,
        sourceVersionId: component.sourceVersionId,
        sourceVersionDate: component.sourceVersionDate,
        targets: component.targets.map((target) => target.target),
        safetyPaths: [],
        ok: false,
        bytes: 0,
        files: 0,
        error: '',
      };
      if (component.blocked) {
        componentResult.error = component.blockedReason || 'This component cannot be restored.';
        context.log(`  Skipped ${component.label}: ${componentResult.error}`);
        itemResult.components.push(componentResult);
        itemResult.ok = false;
        continue;
      }
      let failed = false;
      try {
        // Safety copies are made for every target that will be overwritten. Abort the
        // component if any safety copy fails, before touching live data.
        if (normalized.safety && normalized.safetyRoot) {
          for (const target of component.targets) {
            if (!target.overwrite) continue;
            const sourcePath = safeRelative(target.sourceDirectory, target.sourceRelative);
            if (!sourcePath) continue;
            try {
              const safetyPath = await safetyCopyTarget(
                context,
                target,
                target.target,
                normalized.safetyRoot,
                item.name,
                target.safetyIndex || component.id,
              );
              componentResult.safetyPaths.push(safetyPath);
            } catch (error) {
              if (error instanceof CancelledError) throw error;
              context.log(`  Could not make a safety copy for ${component.label}: ${error.message}. Nothing in this component was changed.`);
              componentResult.error = `Safety copy failed: ${error.message}`;
              failed = true;
              break;
            }
          }
        }
        if (!failed) {
          for (const target of component.targets) {
            context.check();
            const sourcePath = safeRelative(target.sourceDirectory, target.sourceRelative);
            if (!sourcePath) {
              failed = true;
              componentResult.error = `Unsafe path in backup manifest: ${target.sourceRelative}`;
              break;
            }
            try {
              if (target.targetKind === 'manifest' && target.meta?.rewriteEpic) {
                await restoreEpicManifest(context, sourcePath, target.target, target.meta.oldInstall, target.meta.newInstall);
              } else if (target.targetKind === 'directory') {
                if (normalized.conflictMode === 'replace' && await isDirectory(target.target)) {
                  context.log(`  Replacing ${target.target}`);
                  await fs.rm(target.target, { recursive: true, force: true });
                }
                context.log(`  Restoring ${component.label} to ${target.target}`);
                await copyTreeRestore(sourcePath, target.target, context);
              } else {
                context.log(`  Restoring ${path.basename(target.target)} to ${target.target}`);
                await copySingleRestore(sourcePath, target.target, context);
              }
            } catch (error) {
              if (error instanceof CancelledError) throw error;
              context.log(`  ERROR: ${error.message}`);
              componentResult.error = error.message;
              failed = true;
              break;
            }
          }
        }
      } catch (error) {
        if (error instanceof CancelledError) {
          cancelled = true;
          break;
        }
        context.log(`  ERROR: ${error.message}`);
        componentResult.error = error.message;
        failed = true;
      }
      componentResult.ok = !failed;
      componentResult.bytes = context.copiedBytes - beforeBytes;
      componentResult.files = context.copiedFiles - beforeFiles;
      if (!componentResult.ok) {
        itemResult.ok = false;
      } else {
        if (item.kind === 'pcgame' && component.id === 'game') {
          if (item.provider === 'Steam') {
            notes.add('steam');
            if (normalized.custom) notes.add(`steamlib:${steamLibraryDir(normalized.customDir)}`);
          } else if (item.provider === 'Epic') notes.add('epic');
          else notes.add('other');
        }
        if (item.kind === 'emulator' && component.category === 'data') notes.add('emu');
      }
      itemResult.components.push(componentResult);
    }
    if (cancelled) {
      resultItems.push({ ...itemResult, ok: false, cancelled: true });
      break;
    }
    if (itemResult.ok) ok++;
    else problems.push(item.name);
    resultItems.push(itemResult);
    if (context.isCancelled()) { cancelled = true; break; }
  }

  const deletedVersions = [];
  const cleanupProblems = [];
  if (normalized.deleteAfterRestore && !cancelled) {
    for (const itemResult of resultItems) {
      if (itemResult.cancelled) continue;
      const byVersion = new Map();
      for (const component of itemResult.components) {
        const directory = component.sourceVersionDirectory;
        if (!directory) continue;
        if (!byVersion.has(directory)) byVersion.set(directory, []);
        byVersion.get(directory).push(component);
      }
      for (const [directory, components] of byVersion) {
        if (!isHistoryVersion(itemResult.root, directory)) continue;
        if (components.some((component) => !component.ok)) continue;
        try {
          const manifest = await readManifest(directory);
          if (manifest && manifest.pinned === true) continue;
          await fs.rm(path.resolve(directory), { recursive: true, force: true });
          deletedVersions.push({ item: itemResult.name, directory: path.resolve(directory), versionId: components[0].sourceVersionId || '' });
          context.log(`  Removed restored older backup version: ${components[0].sourceVersionId || directory}`);
        } catch (error) {
          cleanupProblems.push(`${itemResult.name}: could not remove restored backup version (${error.message})`);
        }
      }
    }
  }

  context.report(true);
  return {
    ok,
    problems,
    cancelled,
    notes: Array.from(notes),
    restoredBytes: context.copiedBytes,
    restoredFiles: context.copiedFiles,
    safetyRoot: normalized.safety ? normalized.safetyRoot : '',
    deletedVersions,
    cleanupProblems,
    items: resultItems,
    totals: {
      items: plan.items.length,
      components: plan.totals.components,
      restoredComponents: resultItems.reduce((sum, item) => sum + item.components.filter((component) => component.ok).length, 0),
      failedComponents: resultItems.reduce((sum, item) => sum + item.components.filter((component) => !component.ok).length, 0),
    },
  };
}

module.exports = {
  readBackupDetail,
  restoreBackups,
  planRestore,
  expandStored,
  safeRelative,
  normalizeRestoreOptions,
  componentCatalog,
};
