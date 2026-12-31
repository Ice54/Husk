'use client';

import type { KeyboardEvent } from 'react';

// Shared roving-tabindex keyboard handling for role="tab" buttons.
// Left/Right wrap, Home/End jump to the first/last tab, and the tab is
// selected (automatic activation) and focused immediately.
export function handleTabListKeyDown<T extends string>(
  ids: readonly T[],
  current: T,
  onSelect: (id: T) => void,
  event: KeyboardEvent<HTMLButtonElement>,
) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const index = ids.indexOf(current);
  if (index < 0) return;
  let nextIndex = index;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % ids.length;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + ids.length) % ids.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = ids.length - 1;
  else return;
  event.preventDefault();
  const next = ids[nextIndex];
  if (!next) return;
  onSelect(next);
  const list = event.currentTarget.closest('[role="tablist"]');
  const target = list?.querySelector<HTMLButtonElement>(`[role="tab"][data-tab-id="${next}"]`);
  target?.focus();
}
