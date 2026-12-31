'use client';

import { useEffect } from 'react';
import { useScrollLock } from '@/lib/use-dialog';

export interface HuskToast {
  id: string;
  kind?: string;
  title?: string;
  message: string;
}

function CloseGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>;
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function NotificationsPanel({
  entries,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onClear,
  onAction,
}: {
  entries: HuskNotification[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClear: () => void;
  onAction: (entry: HuskNotification) => void;
}) {
  useScrollLock();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return <div className="notifications-panel" role="dialog" aria-label="Notifications">
    <div className="notifications-head">
      <strong>Notifications</strong>
      <div className="notifications-head-actions">
        <button type="button" className="button secondary small" onClick={onMarkAllRead} disabled={!entries.some((entry) => !entry.read)}>Mark all read</button>
        <button type="button" className="button secondary small" onClick={onClear} disabled={entries.length === 0}>Clear</button>
        <button type="button" className="panel-close" aria-label="Close notifications" title="Close notifications" onClick={onClose}><CloseGlyph /></button>
      </div>
    </div>
    {entries.length === 0
      ? <div className="notifications-empty">No notifications yet. Backup results, new library items, and permission prompts will appear here.</div>
      : <div className="notifications-list">
        {entries.map((entry) => <div key={entry.id} className={`notification-row ${entry.read ? '' : 'unread'} kind-${entry.kind}`}>
          <button type="button" className="notification-main" onClick={() => { if (!entry.read) onMarkRead(entry.id); }}>
            <span className="notification-dot" />
            <span className="notification-copy">
              <strong>{entry.title}</strong>
              {entry.message && <span>{entry.message}</span>}
              <small>{formatWhen(entry.createdAt)}</small>
            </span>
          </button>
          {entry.action && entry.actionLabel && <div className="notification-actions">
            <button type="button" className="button secondary small" onClick={() => onAction(entry)}>{entry.actionLabel}</button>
          </div>}
        </div>)}
      </div>}
  </div>;
}

export function ToastStack({ toasts, onDismiss }: { toasts: HuskToast[]; onDismiss: (id: string) => void }) {
  if (toasts.length === 0) return null;
  return <div className="toast-stack" aria-live="polite">
    {toasts.slice(-4).map((toast) => <div key={toast.id} className={`toast kind-${toast.kind || 'info'}`}>
      <div className="toast-copy">
        {toast.title && <strong>{toast.title}</strong>}
        <span>{toast.message}</span>
      </div>
      <button type="button" className="toast-close" aria-label="Dismiss notification" title="Dismiss" onClick={() => onDismiss(toast.id)}><CloseGlyph /></button>
    </div>)}
  </div>;
}
