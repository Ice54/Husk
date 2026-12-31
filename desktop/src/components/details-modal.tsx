'use client';

import { useRef } from 'react';
import { CoverArt } from '@/components/cover-grid';
import { useDialog } from '@/lib/use-dialog';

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

function CheckMark() {
  return <svg className="chk-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 6.5" /></svg>;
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
  const ref = useRef<HTMLDivElement | null>(null);
  useDialog(ref, onClose);

  return <div id="veil" className="on" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="details-modal-title">
      <div className="art"><CoverArt request={art} title={title} /></div>
      <div className="bd">
        <h2 id="details-modal-title">{title}</h2>
        <div><span className="tag">{tag}</span></div>
        <div className="kv">{info.map((row) => <span key={row.label} className="kv-row" style={{ display: 'contents' }}>
          <span>{row.label}</span>
          <span>{row.onOpen ? <button type="button" className="lnk" title={row.value} onClick={row.onOpen}>{row.value}</button> : row.value}</span>
        </span>)}</div>
        <div className="scroll">
          <div className="sub">{rowsHeading}</div>
          {rows.length === 0 ? <div className="hint" style={{ padding: '6px 12px' }}>{rowsEmpty}</div> : rows.map((row) => {
            const clickable = !!(row.onToggle || row.onOpen);
            const content = <>
              {row.selected !== undefined && <span className={`chk ${row.selected ? 'on' : ''}`} aria-hidden="true">{row.selected ? <CheckMark /> : null}</span>}
              <div className="p"><b title={row.title}>{row.title}</b>{row.subtitle && <small>{row.subtitle}</small>}</div>
              {row.size && <span className="z">{row.size}</span>}
            </>;
            if (!clickable) return <div key={row.key} className="sv">{content}</div>;
            const toggle = row.onToggle;
            return <button
              key={row.key}
              type="button"
              className="sv act"
              aria-pressed={row.selected !== undefined && toggle ? row.selected : undefined}
              title={row.onOpen && !toggle ? `Open ${row.title}` : undefined}
              onClick={() => { if (toggle) toggle(); else if (row.onOpen) row.onOpen(); }}
            >{content}</button>;
          })}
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
