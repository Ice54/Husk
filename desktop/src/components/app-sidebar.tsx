'use client';

import type { ReactNode } from 'react';

export type AppPage = 'home' | 'library' | 'backups' | 'activity' | 'settings';

const links: { id: AppPage; label: string; icon: ReactNode }[] = [
  {
    id: 'home',
    label: 'Home',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10.5 12 3.5l8.5 7" /><path d="M5.5 9.5v10h13v-10" /><path d="M9.5 19.5v-6h5v6" /></svg>,
  },
  {
    id: 'library',
    label: 'Library',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="7" height="7" rx="1.5" /><rect x="13.5" y="4" width="7" height="7" rx="1.5" /><rect x="3.5" y="13" width="7" height="7" rx="1.5" /><rect x="13.5" y="13" width="7" height="7" rx="1.5" /></svg>,
  },
  {
    id: 'backups',
    label: 'Backups',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z" /><path d="M4 7.5v4.5c0 1.7 3.6 3 8 3s8-1.3 8-3V7.5" /><path d="M4 12v4.5c0 1.7 3.6 3 8 3s8-1.3 8-3V12" /></svg>,
  },
  {
    id: 'activity',
    label: 'Activity',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h3.5l2-5 4 10 2-5H20" /></svg>,
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.98 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.62 15a1.7 1.7 0 0 0-1.56-1.03H3v-4h.06A1.7 1.7 0 0 0 4.62 8.94a1.7 1.7 0 0 0-.34-1.87l-.06-.06L7.05 4.18l.06.06a1.7 1.7 0 0 0 1.87.34A1.7 1.7 0 0 0 10 3.02V3h4v.02a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06 2.83 2.83-.06.06a1.7 1.7 0 0 0-.34 1.87A1.7 1.7 0 0 0 20.94 10H21v4h-.06A1.7 1.7 0 0 0 19.4 15Z" /></svg>,
  },
];

export function AppSidebar({ page, onNavigate, job, onViewJob }: {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  job?: { kind: 'backup' | 'restore'; running: boolean; paused: boolean } | null;
  onViewJob?: () => void;
}) {
  return <aside className="sidebar">
    <div className="brand">
      <div className="brand-mark" aria-hidden="true">H</div>
      <div><strong>Husk</strong><small>Local game backup</small></div>
    </div>
    <nav className="nav-list" aria-label="Main navigation">
      {links.map((item) => <button
        key={item.id}
        type="button"
        className={`nav-item ${page === item.id ? 'active' : ''}`}
        aria-current={page === item.id ? 'page' : undefined}
        title={item.label}
        onClick={() => onNavigate(item.id)}
      >
        <span className="nav-icon">{item.icon}</span>
        <span>{item.label}</span>
      </button>)}
    </nav>
    <div className="sidebar-bottom">
      {job && job.running ? <>
        <span className={`job-dot ${job.paused ? 'paused' : ''}`} aria-hidden="true" />
        <span className="job-copy">
          <strong>{job.kind === 'backup' ? 'Backing up' : 'Restoring'}</strong>
          <small>{job.paused ? 'Paused' : 'In progress'}</small>
        </span>
        <button type="button" className="job-link" title="View running job" onClick={() => { if (onViewJob) onViewJob(); else onNavigate('backups'); }}>View</button>
      </> : <>
        <span className="status-dot" aria-hidden="true" />
        <span>Local only. Nothing uploaded.</span>
      </>}
    </div>
  </aside>;
}
