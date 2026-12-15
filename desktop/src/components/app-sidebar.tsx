'use client';

export type AppPage = 'home' | 'library' | 'clips' | 'backup' | 'restore' | 'activity' | 'settings';

const links: { id: AppPage; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: '⌂' },
  { id: 'library', label: 'Library', icon: '▦' },
  { id: 'clips', label: 'Clips', icon: '▷' },
  { id: 'backup', label: 'Backup', icon: '⇪' },
  { id: 'restore', label: 'Restore', icon: '↶' },
  { id: 'activity', label: 'Activity', icon: '≋' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
];

export function AppSidebar({ page, onNavigate, admin, onRestartAdmin }: {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  admin?: boolean;
  onRestartAdmin?: () => void;
}) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-mark">H</div><div><strong>Husk</strong><small>Game backup</small></div></div>
    <nav className="nav-list" aria-label="Main navigation">
      {links.map((item) => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => onNavigate(item.id)}><span className="nav-icon">{item.icon}</span><span>{item.label}</span></button>)}
    </nav>
    <div className="sidebar-bottom">
      <span className="status-dot" />
      {admin ? 'Administrator' : <button type="button" className="admin-restart" onClick={onRestartAdmin}>Restart as administrator</button>}
    </div>
  </aside>;
}
