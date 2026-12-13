'use client';

import { useEffect } from 'react';
import { CoverArt } from '@/components/cover-grid';

export interface DetailInfo { label: string; value: string; onOpen?: () => void }
export interface DetailRow {
  key: string;
  title: string;
  subtitle?: string;
  size?: string;
  selected?: boolean;
  onToggle?: () => void;
  onOpen?: () => void;
}

export function DetailsModal({ title, tag, art, info, rowsHeading, rows, rowsEmpty, canAddFolder, addFolderLabel, selected, onToggleSelected, onAddFolder, onClose }: {
  title: string;
  tag: string;
  art: HuskArtRequest | null;
  info: DetailInfo[];
  rowsHeading: string;
  rows: DetailRow[];
  rowsEmpty: string;
  canAddFolder: boolean;
  addFolderLabel: string;
  selected: boolean;
  onToggleSelected: () => void;
  onAddFolder: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return <div id="veil" className="on" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="art"><CoverArt request={art} title={title} /></div>
      <div className="bd">
        <h2>{title}</h2>
        <div><span className="tag">{tag}</span></div>
        <div className="kv">{info.map((row) => <span key={row.label} className="kv-row" style={{ display: 'contents' }}>
          <span>{row.label}</span>
          <span>{row.onOpen ? <a className="lnk" onClick={row.onOpen}>{row.value}</a> : row.value}</span>
        </span>)}</div>
        <div className="scroll">
          <div className="sub">{rowsHeading}</div>
          {rows.length === 0 ? <div className="hint" style={{ padding: '6px 12px' }}>{rowsEmpty}</div> : rows.map((row) => <div key={row.key} className={`sv ${row.onToggle || row.onOpen ? 'act' : ''}`}
            onClick={() => { if (row.onToggle) row.onToggle(); else if (row.onOpen) row.onOpen(); }}>
            {row.selected !== undefined && <span className={`chk ${row.selected ? 'on' : ''}`} aria-hidden="true">{row.selected ? '✓' : ''}</span>}
            <div className="p"><b title={row.title}>{row.title}</b>{row.subtitle && <small>{row.subtitle}</small>}</div>
            {row.size && <span className="z">{row.size}</span>}
          </div>)}
        </div>
        <div className="mf">
          {canAddFolder && <button type="button" className="button secondary small" onClick={onAddFolder}>+ {addFolderLabel}</button>}
          <div className="sp" />
          <button type="button" className="button secondary" onClick={onToggleSelected}>{selected ? 'Remove from backup' : 'Add to backup'}</button>
          <button type="button" className="button primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  </div>;
}
