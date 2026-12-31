'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let modalOpenCount = 0;

function lockBackgroundScroll() {
  modalOpenCount += 1;
  document.body.classList.add('modal-open');
}

function unlockBackgroundScroll() {
  modalOpenCount = Math.max(0, modalOpenCount - 1);
  if (modalOpenCount === 0) document.body.classList.remove('modal-open');
}

// Shared lock for non-useDialog overlays (for example the notifications panel).
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    lockBackgroundScroll();
    return () => unlockBackgroundScroll();
  }, [active]);
}

// `onEscape` lets a dialog dismiss its own nested layers (popovers, drawers)
// first. Returning true means "handled", so the dialog stays open.
export function useDialog<T extends HTMLElement>(ref: RefObject<T | null>, onClose: () => void, onEscape?: () => boolean | void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lockBackgroundScroll();
    const focusable = () => Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => !element.hasAttribute('hidden'));
    const first = focusable()[0];
    if (!node.contains(document.activeElement)) {
      if (first) first.focus(); else { node.tabIndex = -1; node.focus(); }
    }
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (escapeRef.current?.()) return;
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) { event.preventDefault(); node.focus(); return; }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', handler, true);
    return () => {
      document.removeEventListener('keydown', handler, true);
      unlockBackgroundScroll();
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [ref]);
}
