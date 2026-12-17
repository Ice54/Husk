'use client';

import { useEffect, useMemo, useState } from 'react';
import { CoverGrid, type CoverEntry } from '@/components/cover-grid';
import { ClipPlayer } from '@/components/clip-player';
import { DetailsModal, type DetailRow } from '@/components/details-modal';
import { clipArt } from '@/lib/library';
import { huskApi } from '@/lib/husk-api';

export function ClipsView({ clips, scanning, scanStage, formatBytes, selection, onToggle, onToggleMany, onRescan, onAddFolder, onOpenPath, onShowPath, onMessage, embedded = false }: {
  clips: HuskClipGroup[];
  scanning: boolean;
  scanStage: string;
  formatBytes: (value: number) => string;
  selection: Set<string>;
  onToggle: (folder: string) => void;
  onToggleMany: (folders: string[], on: boolean) => void;
  onRescan: () => void;
  onAddFolder: () => void;
  onOpenPath: (value: string) => void;
  onShowPath: (value: string) => void;
  onMessage: (message: string, kind?: string) => void;
  embedded?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<string | null>(null);
  const [player, setPlayer] = useState<HuskClipFile | null>(null);
  const [files, setFiles] = useState<HuskClipFile[]>([]);
  const [loading, setLoading] = useState(false);

  const entries = useMemo<CoverEntry[]>(() => {
    const search = query.trim().toLowerCase();
    return clips
      .filter((group) => !search || group.name.toLowerCase().includes(search) || group.folder.toLowerCase().includes(search))
      .map((group) => {
        const parts = [
          `${group.videos} video${group.videos === 1 ? '' : 's'}`,
          group.images ? `${group.images} image${group.images === 1 ? '' : 's'}` : '',
          formatBytes(group.size),
        ].filter(Boolean);
        return {
          key: group.folder,
          title: group.name,
          sub: parts.join('  ·  '),
          badge: group.newest ? new Date(group.newest).toLocaleDateString() : '',
          group: '',
          art: clipArt(group),
        };
      });
  }, [clips, query, formatBytes]);

  const active = clips.find((group) => group.folder === modal) || null;

  useEffect(() => {
    if (!modal) { setFiles([]); return undefined; }
    let live = true;
    setLoading(true);
    huskApi.getClipFiles(modal)
      .then((found) => { if (live) setFiles(found); })
      .catch((error: unknown) => { if (live) onMessage(error instanceof Error ? error.message : 'Could not read this clip folder.', 'error'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [modal, onMessage]);

  const rows = useMemo<DetailRow[]>(() => files.map((file) => ({
    key: file.path,
    title: file.name,
    subtitle: `${file.isVideo ? 'Video' : 'Image'}${file.audioTracks.length ? ` · ${file.audioTracks.length} audio track${file.audioTracks.length === 1 ? '' : 's'}` : ''} · ${new Date(file.date).toLocaleString()}`,
    size: formatBytes(file.size),
    onOpen: () => setPlayer(file),
  })), [files, formatBytes]);

  async function refreshFiles(folder: string) {
    try {
      const found = await huskApi.getClipFiles(folder);
      setFiles(found);
    } catch {
      // The next open of the folder will retry; keep the current list usable.
    }
  }

  return <>
    {!embedded && <header className="page-header">
      <div><div className="eyebrow">Recordings &amp; screenshots</div><h1>Clips</h1><p>NVIDIA ShadowPlay, Xbox Game Bar, and any folders you add. Tick a card to include it in a backup.</p></div>
      <button type="button" className="button primary" onClick={onRescan} disabled={scanning}>{scanning ? 'Scanning…' : 'Rescan'}</button>
    </header>}
    {!embedded && scanStage && <div className="scan-line" role="status"><span className="spinner" aria-hidden="true" />{scanStage}</div>}

    <div className="lib-tools">
      <label className="field">
        <svg className="field-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
        <input value={query} aria-label="Search clips" placeholder="Search clips" onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button type="button" className="button secondary" onClick={() => onToggleMany(entries.map((entry) => entry.key), true)} disabled={entries.length === 0}>Select all shown</button>
      <button type="button" className="button secondary ghost" onClick={() => onToggleMany(entries.map((entry) => entry.key), false)} disabled={!entries.some((entry) => selection.has(entry.key))}>Clear</button>
      <div className="sp" />
      <button type="button" className="button secondary" onClick={onAddFolder}>Add clip folder</button>
    </div>

    <CoverGrid entries={entries} selected={selection} onToggle={onToggle} onToggleMany={onToggleMany} onOpen={setModal}
      emptyTitle={scanning ? 'Scanning...' : query ? 'No matches' : 'Nothing here yet'}
      emptyText={scanning ? 'This runs in the background. You can keep using Husk.' : query ? 'Try a different search.' : 'No clips found. NVIDIA recordings are normally in Videos\\<game name>. Use "Add clip folder" for OBS or Xbox Game Bar.'} />

    <div className="library-foot">
      <span>{clips.length} clip folder{clips.length === 1 ? '' : 's'} · {entries.filter((entry) => selection.has(entry.key)).length} selected</span>
    </div>

    {active && !player && <DetailsModal
      title={active.name}
      tag="Clips"
      art={clipArt(active)}
      info={[
        { label: 'Folder', value: active.folder, onOpen: () => onOpenPath(active.folder) },
        { label: 'Contents', value: `${active.videos} video(s), ${active.images} image(s)` },
        { label: 'Size', value: formatBytes(active.size) },
      ]}
      rowsHeading={loading ? 'Reading folder…' : 'Files in this folder'}
      rows={loading ? [] : rows}
      rowsEmpty={loading ? '' : 'No playable files were found.'}
      canAddFolder={false}
      addFolderLabel="Add folder"
      selected={selection.has(active.folder)}
      onToggleSelected={() => onToggle(active.folder)}
      onAddFolder={() => { }}
      onClose={() => setModal(null)}
    />}

    {player && <ClipPlayer
      key={player.path}
      file={player}
      files={files}
      formatBytes={formatBytes}
      onNavigate={setPlayer}
      onClose={() => setPlayer(null)}
      onOpenPath={onOpenPath}
      onShowPath={onShowPath}
      onFileCreated={() => {
        if (modal) void refreshFiles(modal);
      }}
      onDelete={async (file: HuskClipFile) => {
        try {
          await huskApi.deleteClip(modal || '', file.path);
          setFiles((current) => current.filter((item) => item.path !== file.path));
          setPlayer(null);
          onMessage(`Moved ${file.name} to the Recycle Bin.`);
          onRescan();
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not delete clip.';
          onMessage(message, 'error');
          throw error;
        }
      }}
    />}
  </>;
}
