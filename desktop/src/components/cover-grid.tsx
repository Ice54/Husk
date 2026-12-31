'use client';

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { artRequestKey, loadArt, peekArtCache } from '@/lib/art-cache';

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

// Cover art waits until the card is near the viewport, then reads through the
// small bounded renderer cache instead of calling the main process on every
// remount. A cached URL renders immediately with no placeholder flash.
export const CoverArt = memo(function CoverArt({ request, title }: { request: HuskArtRequest | null; title: string }) {
  const requestKey = artRequestKey(request);
  const holderRef = useRef<HTMLDivElement>(null);
  const [art, setArt] = useState<{ key: string; url: string } | null>(() => {
    const cached = requestKey ? peekArtCache(requestKey) : undefined;
    return cached ? { key: requestKey, url: cached } : null;
  });
  const [visibleKey, setVisibleKey] = useState(() => {
    if (!requestKey) return '';
    return peekArtCache(requestKey) !== undefined ? requestKey : '';
  });

  useEffect(() => {
    if (!requestKey) {
      setVisibleKey('');
      return undefined;
    }
    const cached = peekArtCache(requestKey);
    if (cached !== undefined) {
      setArt((current) => (current?.key === requestKey && current.url === cached ? current : { key: requestKey, url: cached }));
      setVisibleKey(requestKey);
      return undefined;
    }
    setVisibleKey((current) => (current === requestKey ? current : ''));
    const node = holderRef.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setVisibleKey(requestKey);
      return undefined;
    }
    const observer = new IntersectionObserver((observed) => {
      if (observed.some((entry) => entry.isIntersecting)) {
        setVisibleKey(requestKey);
        observer.disconnect();
      }
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [requestKey]);

  useEffect(() => {
    if (!requestKey || visibleKey !== requestKey) return undefined;
    const cached = peekArtCache(requestKey);
    if (cached !== undefined) {
      setArt((current) => (current?.key === requestKey && current.url === cached ? current : { key: requestKey, url: cached }));
      return undefined;
    }
    let live = true;
    loadArt(JSON.parse(requestKey) as HuskArtRequest, requestKey).then((value) => {
      if (live && value) setArt({ key: requestKey, url: value });
    });
    return () => { live = false; };
  }, [visibleKey, requestKey]);

  const source = art?.key === requestKey ? art.url : '';

  return <div ref={holderRef} className="cover" style={{ '--h': hue(title) } as CSSProperties}>
    <div className="ph">{(title.trim()[0] || '?').toUpperCase()}</div>
    {source && <img className="ok" src={source} alt="" loading="lazy" decoding="async" />}
  </div>;
});

function Check({ state }: { state: 'on' | 'off' | 'part' }) {
  return <span className={`chk ${state === 'on' ? 'on' : state === 'part' ? 'part' : ''}`} aria-hidden="true">{state === 'on' ? '✓' : ''}</span>;
}

export const CoverGrid = memo(function CoverGrid({ entries, selected, onToggle, onToggleMany, onOpen, emptyTitle, emptyText, emptyActionLabel, onEmptyAction }: {
  entries: CoverEntry[];
  selected: Set<string>;
  onToggle: (key: string) => void;
  onToggleMany: (keys: string[], on: boolean) => void;
  onOpen: (key: string) => void;
  emptyTitle: string;
  emptyText: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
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
    return <div className="lib-empty">
      <b>{emptyTitle}</b>
      <p>{emptyText}</p>
      {emptyActionLabel && onEmptyAction && <button type="button" className="button secondary" onClick={onEmptyAction}>{emptyActionLabel}</button>}
    </div>;
  }

  return <div className="lib-body">
    {groups.map((group) => {
      const checked = group.entries.filter((entry) => selected.has(entry.key)).length;
      const state = checked === 0 ? 'off' : checked === group.entries.length ? 'on' : 'part';
      return <section key={group.name || '__all'}>
        {group.name && <button type="button" className="ghead"
          aria-label={`${state === 'on' ? 'Clear' : 'Select'} all ${group.name} (${group.entries.length})`}
          onClick={() => onToggleMany(group.entries.map((entry) => entry.key), state !== 'on')}>
          <Check state={state} />
          <span>{group.name}</span>
          <span className="cnt">{group.entries.length}</span>
        </button>}
        <div className="grid">
          {group.entries.map((entry) => {
            const isSelected = selected.has(entry.key);
            return <div key={entry.key} className={`c ${isSelected ? 'on' : ''}`}>
              <button type="button" className="c-open" aria-label={`Details for ${entry.title}`} onClick={() => onOpen(entry.key)}>
                <CoverArt request={entry.art} title={entry.title} />
                <div className="meta"><div className="t" title={entry.title}>{entry.title}</div><div className="s" title={entry.sub}>{entry.sub}</div></div>
              </button>
              <button type="button" className="chk-hit" aria-label={isSelected ? `Remove ${entry.title} from backup` : `Add ${entry.title} to backup`}
                title={isSelected ? `Remove ${entry.title} from backup` : `Add ${entry.title} to backup`}
                aria-pressed={isSelected}
                onClick={(event) => { event.stopPropagation(); onToggle(entry.key); }}>
                <span className={`chk ${isSelected ? 'on' : ''}`} aria-hidden="true">{isSelected ? '✓' : ''}</span>
              </button>
              {entry.badge && <span className="badge" aria-hidden="true">{entry.badge}</span>}
            </div>;
          })}
        </div>
      </section>;
    })}
  </div>;
});
