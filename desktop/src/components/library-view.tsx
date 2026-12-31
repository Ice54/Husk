'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ClipsView } from '@/components/clips-view';
import { CoverGrid, type CoverEntry } from '@/components/cover-grid';
import { DetailsModal, type DetailRow } from '@/components/details-modal';
import { huskApi } from '@/lib/husk-api';
import { emulatorArt, emulatorKey, gameArt, romArt, romGroupName, type LibrarySelection } from '@/lib/library';
import { plural } from '@/lib/plural';
import { handleTabListKeyDown } from '@/lib/use-tabs';

type LibraryTab = 'games' | 'emulators' | 'roms' | 'clips';
type SaveKind = 'games' | 'emulators';

const tabIds: readonly LibraryTab[] = ['games', 'emulators', 'roms', 'clips'];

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

function SearchClear({ onClick }: { onClick: () => void }) {
  return <button type="button" className="field-clear" aria-label="Clear search" title="Clear search (Esc)" onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
  </button>;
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
  const deferredQuery = useDeferredValue(query);
  const [romMode, setRomMode] = useState<'console' | 'franchise'>('console');
  const [modal, setModal] = useState<{ tab: Exclude<LibraryTab, 'clips'>; key: string } | null>(null);

  const counts = useMemo(() => ({
    games: result?.games.length || 0,
    emulators: result?.emulators.length || 0,
    roms: result?.roms.length || 0,
    clips: result?.clips.length || 0,
  }), [result]);

  const search = deferredQuery.trim().toLowerCase();
  const hasQuery = query.trim().length > 0;

  // Escape clears a filter from anywhere in the active Library panel (not while
  // a dialog is open or while editing another control).
  useEffect(() => {
    if (!hasQuery) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, select, textarea, [contenteditable="true"], [role="dialog"], .modal')) return;
      if (document.querySelector('.dialog-veil, .modal, .clip-veil, #veil.on')) return;
      setQuery('');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasQuery]);

  const entries = useMemo<CoverEntry[]>(() => {
    if (!result || tab === 'clips') return [];
    if (tab === 'games') {
      return result.games
        .filter((game) => matches(search, game.name, game.provider, game.installPath))
        .map((game) => {
          const saves = game.saves.filter((save) => save.selected !== false).length;
          return {
            key: game.installPath,
            title: game.name,
            sub: `${formatBytes(game.size)}${saves ? `  ·  ${plural(saves, 'save')}` : ''}`,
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
  }, [result, tab, search, romMode, formatBytes]);

  const activeSelection = tab === 'games' ? selection.games : tab === 'emulators' ? selection.emulators : tab === 'roms' ? selection.roms : selection.clips;
  const selectedInView = useMemo(() => entries.filter((entry) => activeSelection.has(entry.key)).length, [entries, activeSelection]);

  const allTabKeys = useMemo(() => {
    if (!result || tab === 'clips') return [];
    if (tab === 'games') return result.games.map((game) => game.installPath);
    if (tab === 'emulators') return result.emulators.map((emulator) => emulatorKey(emulator));
    return result.roms.map((rom) => rom.path);
  }, [result, tab]);

  const totalSelected = useMemo(
    () => allTabKeys.reduce((count, key) => count + (activeSelection.has(key) ? 1 : 0), 0),
    [allTabKeys, activeSelection],
  );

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
      { label: 'Size', value: `${formatBytes(rom.size)}${rom.saves.length ? ` (includes ${plural(rom.saves.length, 'save file')})` : ''}` },
      ...(rom.parts.length ? [{ label: 'Extra files', value: plural(rom.parts.length, 'disc track') }] : []),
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
    ? 'No games found. Add a game folder to include one by hand.'
    : tab === 'emulators'
      ? 'No emulators found. Add an emulator folder if yours lives somewhere unusual.'
      : 'No ROMs found. Add a ROM folder to point Husk at your collection.';

  function selectTab(next: LibraryTab) {
    setTab(next);
    setQuery('');
    setModal(null);
  }

  function renderCoverPanel(panelTab: Exclude<LibraryTab, 'clips'>) {
    return <>
      <div className="lib-tools">
        <div className="field">
          <svg className="field-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
          <input value={query} data-search-input="library" aria-label="Search library" placeholder="Search"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); } }} />
          {query && <SearchClear onClick={() => setQuery('')} />}
        </div>
        {panelTab === 'roms' && <select className="sel" aria-label="Group ROMs" value={romMode} onChange={(event) => setRomMode(event.target.value === 'franchise' ? 'franchise' : 'console')}>
          <option value="console">Group by console</option>
          <option value="franchise">Group by franchise</option>
        </select>}
        <button type="button" className="button secondary" onClick={() => onToggleMany(panelTab, entries.map((entry) => entry.key), true)} disabled={entries.length === 0}>Select all shown</button>
        <button type="button" className="button secondary ghost" onClick={() => onToggleMany(panelTab, entries.map((entry) => entry.key), false)} disabled={selectedInView === 0}>{hasQuery ? 'Clear shown' : 'Clear'}</button>
        {hasQuery && totalSelected > selectedInView && <button type="button" className="button secondary ghost" onClick={() => onToggleMany(panelTab, allTabKeys, false)}>Clear all selected</button>}
        {hasQuery && <span className="lib-result-count" role="status">{plural(entries.length, 'result')}</span>}
        <div className="sp" />
        <button type="button" className="button secondary" onClick={() => onAddFolder(tabInfo[panelTab].folderKind)}>{tabInfo[panelTab].add}</button>
      </div>

      <CoverGrid entries={entries} selected={activeSelection} onToggle={(key) => onToggle(panelTab, key)} onToggleMany={(keys, on) => onToggleMany(panelTab, keys, on)} onOpen={(key) => setModal({ tab: panelTab, key })}
        emptyTitle={scanning ? 'Scanning…' : hasQuery ? 'No matches' : 'Nothing here yet'}
        emptyText={scanning ? 'This runs in the background. You can keep using Husk.' : hasQuery ? 'Try a different search.' : emptyText}
        emptyActionLabel={scanning ? undefined : hasQuery ? 'Clear search' : tabInfo[panelTab].add}
        onEmptyAction={scanning ? undefined : hasQuery ? () => setQuery('') : () => onAddFolder(tabInfo[panelTab].folderKind)} />

      <div className="library-foot">
        <span>{scanCached ? 'Cached result' : 'Fresh scan'}{scannedAt ? ` · ${new Date(scannedAt).toLocaleString()}` : ''} · {hasQuery ? `${selectedInView} selected in view · ${totalSelected} selected in this tab` : `${totalSelected} selected in this tab`}</span>
        {result?.notes?.length ? <span className="library-notes" title={result.notes.join('\n')}>{plural(result.notes.length, 'scan note')}</span> : null}
      </div>
    </>;
  }

  return <>
    <header className="page-header">
      <div>
        <div className="eyebrow">Your collection</div>
        <h1>Library</h1>
        <p>Tick covers to choose what goes in a backup. Open a cover for details.</p>
      </div>
      <button type="button" className="button primary" onClick={onRescan} disabled={scanning}>{scanning ? 'Scanning…' : 'Rescan'}</button>
    </header>
    {scanning && scanStage && <div className="scan-line" role="status"><span className="spinner" aria-hidden="true" />{scanStage}</div>}

    <div className="tabs" role="tablist" aria-label="Library sections">
      {tabIds.map((id) => <button
        key={id}
        type="button"
        role="tab"
        id={`library-tab-${id}`}
        data-tab-id={id}
        aria-selected={tab === id}
        aria-controls={`library-panel-${id}`}
        tabIndex={tab === id ? 0 : -1}
        className={`tab ${tab === id ? 'on' : ''}`}
        onClick={() => selectTab(id)}
        onKeyDown={(event) => handleTabListKeyDown(tabIds, tab, selectTab, event)}
      >
        {tabInfo[id].label}<span className="k">{counts[id]}</span>
      </button>)}
    </div>

    {(['games', 'emulators', 'roms'] as const).map((panelTab) => <div
      key={panelTab}
      role="tabpanel"
      id={`library-panel-${panelTab}`}
      aria-labelledby={`library-tab-${panelTab}`}
      tabIndex={0}
      hidden={tab !== panelTab}
    >
      {tab === panelTab && renderCoverPanel(panelTab)}
    </div>)}
    <div role="tabpanel" id="library-panel-clips" aria-labelledby="library-tab-clips" tabIndex={0} hidden={tab !== 'clips'}>
      {tab === 'clips' && <ClipsView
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
      />}
    </div>

    {detail && modal && <DetailsModal {...detail} onClose={() => setModal(null)} onAddFolder={addItemFolder} />}
  </>;
}
