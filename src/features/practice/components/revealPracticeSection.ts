import type { MouseEvent } from 'react';

/** Open collapsed tools before moving keyboard focus to a section heading. */
export function focusPracticeSection(id: string): boolean {
  const target = document.getElementById(id);
  if (!target) return false;
  for (let parent = target.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
  target.tabIndex = -1;
  target.focus();
  return true;
}

export function revealSection(event: MouseEvent<HTMLAnchorElement>, id: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!document.getElementById(id)) return;
  event.preventDefault();
  window.history.pushState(window.history.state, '', '#' + id);
  focusPracticeSection(id);
}
