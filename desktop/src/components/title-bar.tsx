'use client';

import { useEffect, useState } from 'react';
import { huskApi } from '@/lib/husk-api';

export function WindowTitleBar({
  unreadCount,
  notificationsOpen,
  onToggleNotifications,
}: {
  unreadCount: number;
  notificationsOpen: boolean;
  onToggleNotifications: () => void;
}) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let live = true;
    huskApi.getWindowState().then((state) => { if (live) setMaximized(!!state.maximized); }).catch(() => {});
    const off = huskApi.onEvent((message) => {
      if (message.event === 'window-state') setMaximized(!!message.maximized);
    });
    return () => { live = false; off(); };
  }, []);

  function toggleMaximize() {
    huskApi.toggleMaximizeWindow().then((state) => setMaximized(!!state.maximized)).catch(() => {});
  }

  return <div className="titlebar">
    <div className="titlebar-drag" title="Double-click to maximize or restore" onDoubleClick={(event) => { if (event.button === 0) toggleMaximize(); }} />
    <div className="titlebar-actions">
      <button
        type="button"
        className={`titlebar-bell ${notificationsOpen ? 'active' : ''}`}
        aria-label={unreadCount ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        title="Notifications"
        onClick={onToggleNotifications}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unreadCount > 0 && <span className="bell-dot" />}
      </button>
      <button type="button" className="titlebar-btn" aria-label="Minimize" title="Minimize" onClick={() => { void huskApi.minimizeWindow(); }}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6h10" stroke="currentColor" strokeWidth="1.4" /></svg>
      </button>
      <button
        type="button"
        className="titlebar-btn"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        title={maximized ? 'Restore' : 'Maximize'}
        onClick={toggleMaximize}
      >
        {maximized
          ? <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 3V1h7v7H9M1 4h7v7H1z" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
          : <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>}
      </button>
      <button type="button" className="titlebar-btn close" aria-label="Close" title="Close" onClick={() => { void huskApi.closeWindow(); }}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg>
      </button>
    </div>
  </div>;
}
