'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { huskApi } from '@/lib/husk-api';

export interface CoverEntry {
  key: string;
  title: string;
  sub: string;
  badge?: string;
  group?: string;
  art: HuskArtRequest | null;
}

function hue(title: string) {
  let value = 0;
  for (const char of title) value = (value * 31 + char.charCodeAt(0)) % 360;
  return value;
}

export function CoverArt({ request, title }: { request: HuskArtRequest | null; title: string }) {
  const [source, setSource] = useState('');
  const requestKey = request ? JSON.stringify(request) : '';
  useEffect(() => {
    let live = true;
    setSource('');
    if (!requestKey) return () => { live = false; };
    huskApi.getArt(JSON.parse(requestKey) as HuskArtRequest)
      .then((value) => { if (live && value) setSource(value); })
      .catch(() => { });
    return () => { live = false; };
  }, [requestKey]);
  return <div className="cover" style={{ '--h': hue(title) } as CSSProperties}>
    <div className="ph">{(title.trim()[0] || '?').toUpperCase()}</div>
    {source && <img className="ok" src={source} alt="" />}
  </div>;
}

function Check({ state }: { state: 'on' | 'off' | 'part' }) {
  return <span className={`chk ${state === 'on' ? 'on' : state === 'part' ? 'part' : ''}`} aria-hidden="true">{state === 'on' ? '✓' : ''}</span>;
}

export function CoverGrid({ entries, selected, onToggle, onToggleMany, onOpen, emptyTitle, emptyText }: {
  entries: CoverEntry[];
  selected: Set<string>;
  onToggle: (key: string) => void;
  onToggleMany: (keys: string[], on: boolean) => void;
  onOpen: (key: string) => void;
  emptyTitle: string;
  emptyText: string;
}) {
  const groups = useMemo(() => {
    const result: { name: string; entries: CoverEntry[] }[] = [];
    for (const entry of entries) {
      const name = entry.group || '';
      const last = result[result.length - 1];
      if (last && last.name === name) last.entries.push(entry);
      else result.push({ name, entries: [entry] });
    }
    return result;
  }, [entries]);

  if (entries.length === 0) {
    return <div className="lib-empty"><b>{emptyTitle}</b>{emptyText}</div>;
  }

  return <div className="lib-body">
    {groups.map((group) => {
      const checked = group.entries.filter((entry) => selected.has(entry.key)).length;
      const state = checked === 0 ? 'off' : checked === group.entries.length ? 'on' : 'part';
      return <section key={group.name || '__all'}>
        {group.name && <button type="button" className="ghead" onClick={() => onToggleMany(group.entries.map((entry) => entry.key), state !== 'on')}>
          <Check state={state} />
          <span>{group.name}</span>
          <span className="cnt">{group.entries.length}</span>
        </button>}
        <div className="grid">
          {group.entries.map((entry) => {
            const isSelected = selected.has(entry.key);
            return <div key={entry.key} className={`c ${isSelected ? 'on' : ''}`} role="button" tabIndex={0}
              onClick={() => onOpen(entry.key)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(entry.key); } }}>
              <CoverArt request={entry.art} title={entry.title} />
              <button type="button" className={`chk ${isSelected ? 'on' : ''}`} aria-label={isSelected ? 'Remove from backup' : 'Add to backup'}
                onClick={(event) => { event.stopPropagation(); onToggle(entry.key); }}>{isSelected ? '✓' : ''}</button>
              {entry.badge && <span className="badge">{entry.badge}</span>}
              <div className="meta"><div className="t" title={entry.title}>{entry.title}</div><div className="s" title={entry.sub}>{entry.sub}</div></div>
            </div>;
          })}
        </div>
      </section>;
    })}
  </div>;
}
