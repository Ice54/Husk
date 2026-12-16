'use client';

import { useMemo, useState } from 'react';
import { ClipsView } from '@/components/clips-view';
import { CoverGrid, type CoverEntry } from '@/components/cover-grid';
import { DetailsModal, type DetailRow } from '@/components/details-modal';
import { huskApi } from '@/lib/husk-api';
import { emulatorArt, emulatorKey, gameArt, romArt, romGroupName, type LibrarySelection } from '@/lib/library';

type LibraryTab = 'games' | 'emulators' | 'roms' | 'clips';
type SaveKind = 'games' | 'emulators';

const tabInfo: Record<LibraryTab, { label: string; add: string; folderKind: HuskLibraryFolderKind }> = {
  games: { label: 'Games', add: 'Add game folder', folderKind: 'games' },
  emulators: { label: 'Emulators', add: 'Add emulator folder', folderKind: 'emulators' },
  roms: { label: 'ROMs', add: 'Add ROM folder', folderKind: 'roms' },
  clips: { label: 'Clips', add: 'Add clip folder', folderKind: 'clips' },
};

function matches(query: string, ...values: string[]) {
  if (!query) return true;
  return values.some((value) => value.toLowerCase().includes(query));
}

export function LibraryView({ result, scanning, scanStage, scanCached, scannedAt, selection, formatBytes, onToggle, onToggleMany, onRescan, onAddFolder, onToggleSave, onAddItemFolder, onOpenPath, onShowPath, onMessage }: {
  result: HuskScanResult | null;
  scanning: boolean;
  scanStage: string;
  scanCached: boolean;
  scannedAt: number;
  selection: LibrarySelection;
  formatBytes: (value: number) => string;
  onToggle: (kind: LibraryTab, key: string) => void;
  onToggleMany: (kind: LibraryTab, keys: string[], on: boolean) => void;
  onRescan: () => void;
  onAddFolder: (kind: HuskLibraryFolderKind) => void;
  onToggleSave: (kind: SaveKind, key: string, index: number) => void;
  onAddItemFolder: (kind: SaveKind, key: string, folder: string) => void;
  onOpenPath: (value: string) => void;
  onShowPath: (value: string) => void;
  onMessage: (message: string) => void;
}) {
  const [tab, setTab] = useState<LibraryTab>('games');
  const [query, setQuery] = useState('');
  const [romMode, setRomMode] = useState<'console' | 'franchise'>('console');
  const [modal, setModal] = useState<{ tab: Exclude<LibraryTab, 'clips'>; key: string } | null>(null);

  const counts = {
    games: result?.games.length || 0,
    emulators: result?.emulators.length || 0,
    roms: result?.roms.length || 0,
    clips: result?.clips.length || 0,
  };

  const entries = useMemo<CoverEntry[]>(() => {
    if (!result || tab === 'clips') return [];
    const search = query.trim().toLowerCase();
    if (tab === 'games') {
      return result.games
        .filter((game) => matches(search, game.name, game.provider, game.installPath))
        .map((game) => {
          const saves = game.saves.filter((save) => save.selected !== false).length;
          return {
            key: game.installPath,
            title: game.name,
            sub: `${formatBytes(game.size)}${saves ? `  ·  ${saves} ${saves === 1 ? 'save' : 'saves'}` : ''}`,
            badge: game.provider,
            group: game.provider,
            art: gameArt(game),
          };
        });
    }
    if (tab === 'emulators') {
      return result.emulators
        .filter((emulator) => matches(search, emulator.name, emulator.systems, emulator.exe, emulator.programDir))
        .map((emulator) => ({
          key: emulatorKey(emulator),
          title: emulator.name,
          sub: `${emulator.systems}  ·  ${formatBytes(emulator.size)}`,
          badge: emulator.exe ? 'Installed' : 'Settings only',
          group: '',
          art: emulatorArt(emulator),
        }));
    }
    const sorted = [...result.roms].sort((a, b) => {
      const groupA = romGroupName(a, romMode);
      const groupB = romGroupName(b, romMode);
      if (groupA !== groupB) {
        if (groupA === 'Other') return 1;
        if (groupB === 'Other') return -1;
        return groupA.localeCompare(groupB, undefined, { sensitivity: 'base' });
      }
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
    return sorted
      .filter((rom) => matches(search, rom.title, rom.system.name, rom.franchise, rom.fileName))
      .map((rom) => ({
        key: rom.path,
        title: rom.title,
        sub: romMode === 'franchise' ? rom.system.name : rom.franchise === 'Other' ? formatBytes(rom.size) : `${rom.franchise}  ·  ${formatBytes(rom.size)}`,
        badge: rom.fileName.split('.').pop()?.toUpperCase() || '',
        group: romGroupName(rom, romMode),
        art: romArt(rom),
      }));
  }, [result, tab, query, romMode, formatBytes]);

  const activeSelection = tab === 'games' ? selection.games : tab === 'emulators' ? selection.emulators : tab === 'roms' ? selection.roms : selection.clips;
  const selectedCount = tab === 'clips'
    ? (result?.clips || []).filter((clip) => selection.clips.has(clip.folder)).length
    : entries.filter((entry) => activeSelection.has(entry.key)).length;

  const detail = useMemo(() => {
    if (!modal || !result) return null;
    if (modal.tab === 'games') {
      const game = result.games.find((entry) => entry.installPath === modal.key);
      if (!game) return null;
      return {
        title: game.name, tag: game.provider, art: gameArt(game),
        info: [
          { label: 'Location', value: game.installPath, onOpen: () => onOpenPath(game.installPath) },
          { label: 'Size on disk', value: formatBytes(game.size) },
        ],
        rows: game.saves.map((save, index): DetailRow => ({
          key: `${save.folder}|${index}`,
          title: save.folder,
          subtitle: save.source,
          selected: save.selected !== false,
          onToggle: () => onToggleSave('games', game.installPath, index),
        })),
        rowsHeading: 'Save folders to include in backups',
        rowsEmpty: 'No save folders were found automatically. Use "Add folder" if you know where this game keeps them.',
        canAddFolder: true,
        addFolderLabel: 'Add folder',
        selected: selection.games.has(game.installPath),
        onToggleSelected: () => onToggle('games', game.installPath),
      };
    }
    if (modal.tab === 'emulators') {
      const emulator = result.emulators.find((entry) => emulatorKey(entry) === modal.key);
      if (!emulator) return null;
      return {
        title: emulator.name, tag: 'Emulator', art: emulatorArt(emulator),
        info: [
          { label: 'Systems', value: emulator.systems },
          { label: 'Program', value: emulator.exe || 'Program folder not found. Only its settings and saves were located.', onOpen: emulator.exe ? () => onShowPath(emulator.exe) : undefined },
        ],
        rows: emulator.comps.map((comp, index): DetailRow => ({
          key: `${comp.folder}|${index}`,
          title: comp.label,
          subtitle: comp.folder,
          size: comp.size >= 0 ? formatBytes(comp.size) : '...',
          selected: comp.selected !== false,
          onToggle: () => onToggleSave('emulators', emulatorKey(emulator), index),
        })),
        rowsHeading: 'What to back up',
        rowsEmpty: 'Nothing was found for this emulator.',
        canAddFolder: true,
        addFolderLabel: 'Add folder',
        selected: selection.emulators.has(emulatorKey(emulator)),
        onToggleSelected: () => onToggle('emulators', emulatorKey(emulator)),
      };
    }
    const rom = result.roms.find((entry) => entry.path === modal.key);
    if (!rom) return null;
    const info = [
      { label: 'Console', value: rom.system.name },
      { label: 'Franchise', value: rom.franchise },
      ...(rom.headerTitle ? [{ label: 'Title in ROM', value: rom.headerTitle }] : []),
      { label: 'File', value: rom.path, onOpen: () => onShowPath(rom.path) },
      { label: 'Size', value: `${formatBytes(rom.size)}${rom.saves.length ? ` (includes ${rom.saves.length} save file${rom.saves.length === 1 ? '' : 's'})` : ''}` },
      ...(rom.parts.length ? [{ label: 'Extra files', value: `${rom.parts.length} disc track(s)` }] : []),
    ];
    return {
      title: rom.title, tag: rom.system.name, art: romArt(rom), info,
      rows: [] as DetailRow[],
      rowsHeading: 'Included automatically',
      rowsEmpty: 'The ROM file, its save files, and any extra disc tracks are included.',
      canAddFolder: false,
      addFolderLabel: 'Add folder',
      selected: selection.roms.has(rom.path),
      onToggleSelected: () => onToggle('roms', rom.path),
    };
  }, [modal, result, selection, formatBytes, onOpenPath, onShowPath, onToggleSave, onToggle]);

  async function addItemFolder() {
    if (!modal || !detail || !detail.canAddFolder) return;
    const kind: SaveKind = modal.tab === 'games' ? 'games' : 'emulators';
    try {
      const folder = await huskApi.chooseFolder(kind === 'games' ? 'Pick a folder where this game keeps its saves' : 'Pick a folder to include with this emulator');
      if (folder) onAddItemFolder(kind, modal.key, folder);
    } catch (error) { onMessage(error instanceof Error ? error.message : 'Could not add the folder.'); }
  }

  const emptyText = tab === 'games'
    ? 'No games found. Use "Add game folder" to add one by hand.'
    : tab === 'emulators'
      ? 'No emulators found. Use "Add emulator folder" if yours lives somewhere unusual.'
      : 'No ROMs found. Use "Add ROM folder" to point Husk at your collection.';

  return <>
    <header className="page-header">
      <div>
        <div className="eyebrow">Your collection</div>
        <h1>Library</h1>
        <p>Tick covers to choose what goes in a backup. Click a cover for details.</p>
      </div>
      <button type="button" className="button primary" onClick={onRescan} disabled={scanning}>{scanning ? 'Scanning…' : 'Rescan'}</button>
    </header>
    {scanning && scanStage && <div className="scan-line" role="status"><span className="spinner" aria-hidden="true" />{scanStage}</div>}

    <div className="tabs" role="tablist" aria-label="Library sections">
      {(Object.keys(tabInfo) as LibraryTab[]).map((id) => <button
        key={id}
        type="button"
        role="tab"
        aria-selected={tab === id}
        className={`tab ${tab === id ? 'on' : ''}`}
        onClick={() => { setTab(id); setQuery(''); setModal(null); }}
      >
        {tabInfo[id].label}<span className="k">{counts[id]}</span>
      </button>)}
    </div>

    {tab === 'clips' ? <ClipsView
      embedded
      clips={result?.clips || []}
      scanning={scanning}
      scanStage={scanStage}
      formatBytes={formatBytes}
      selection={selection.clips}
      onToggle={(folder) => onToggle('clips', folder)}
      onToggleMany={(folders, on) => onToggleMany('clips', folders, on)}
      onRescan={onRescan}
      onAddFolder={() => onAddFolder('clips')}
      onOpenPath={onOpenPath}
      onShowPath={onShowPath}
      onMessage={onMessage}
    /> : <>
      <div className="lib-tools">
        <label className="field">
          <svg className="field-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
          <input value={query} aria-label="Search library" placeholder="Search" onChange={(event) => setQuery(event.target.value)} />
        </label>
        {tab === 'roms' && <select className="sel" aria-label="Group ROMs" value={romMode} onChange={(event) => setRomMode(event.target.value === 'franchise' ? 'franchise' : 'console')}>
          <option value="console">Group by console</option>
          <option value="franchise">Group by franchise</option>
        </select>}
        <button type="button" className="button secondary" onClick={() => onToggleMany(tab, entries.map((entry) => entry.key), true)} disabled={entries.length === 0}>Select all shown</button>
        <button type="button" className="button secondary ghost" onClick={() => onToggleMany(tab, entries.map((entry) => entry.key), false)} disabled={selectedCount === 0}>Clear</button>
        <div className="sp" />
        <button type="button" className="button secondary" onClick={() => onAddFolder(tabInfo[tab].folderKind)}>{tabInfo[tab].add}</button>
      </div>

      <CoverGrid entries={entries} selected={activeSelection} onToggle={(key) => onToggle(tab, key)} onToggleMany={(keys, on) => onToggleMany(tab, keys, on)} onOpen={(key) => setModal({ tab, key })}
        emptyTitle={scanning ? 'Scanning…' : query ? 'No matches' : 'Nothing here yet'}
        emptyText={scanning ? 'This runs in the background. You can keep using Husk.' : query ? 'Try a different search.' : emptyText} />

      <div className="library-foot">
        <span>{scanCached ? 'Cached result' : 'Fresh scan'}{scannedAt ? ` · ${new Date(scannedAt).toLocaleString()}` : ''} · {selectedCount} selected in this tab</span>
        {result?.notes?.length ? <span className="library-notes" title={result.notes.join('\n')}>{result.notes.length} scan note(s)</span> : null}
      </div>
    </>}

    {detail && modal && <DetailsModal {...detail} onClose={() => setModal(null)} onAddFolder={addItemFolder} />}
  </>;
}
