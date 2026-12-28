'use client';

import { useId, useRef } from 'react';
import { useDialog } from '@/lib/use-dialog';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

// Accessible in-app replacement for window.confirm. Cancel comes first in the
// DOM so useDialog focuses the safe choice by default; Escape and backdrop
// clicks dismiss without confirming.
export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
  const titleId = `${id}-title`;
  const messageId = `${id}-message`;
  useDialog(ref, onCancel);

  return <div className="dialog-veil" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <div ref={ref} className="dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={messageId}>
      <div className="dialog-head">
        <div>
          <h2 id={titleId}>{title}</h2>
          <p id={messageId} className="muted">{message}</p>
        </div>
      </div>
      <div className="dialog-actions confirm-dialog-actions">
        <button type="button" className="button secondary" onClick={onCancel}>{cancelLabel}</button>
        <button type="button" className={`button ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </div>
  </div>;
}
