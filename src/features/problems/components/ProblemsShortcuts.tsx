import { useKeyboardShortcuts } from '@/shared/hooks/useKeyboardShortcuts';
import { requestNavigation } from '@/app/navigation';
import { useCallback, useEffect } from 'react';

/**
 * Problems page specific keyboard shortcuts.
 */
export function ProblemsShortcuts() {
  const { registerShortcuts } = useKeyboardShortcuts();

  const shortcuts = useCallback(() => [
    // Search/filter
    {
      key: '/',
      description: 'Focus problem search',
      action: () => {
        const searchInput = document.querySelector('input[placeholder*="Search problems"]') as HTMLInputElement;
        if (searchInput) searchInput.focus();
      },
      category: 'Problems',
    },
    // Tag filters
    {
      key: 'T',
      description: 'Toggle tag filter panel',
      action: () => {
        const event = new CustomEvent('problems:toggle-tag-filters');
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    // Rating filter
    {
      key: 'R',
      description: 'Toggle rating filter',
      action: () => {
        const event = new CustomEvent('problems:toggle-rating-filter');
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    // Verdict filter
    {
      key: 'V',
      description: 'Toggle verdict filter',
      action: () => {
        const event = new CustomEvent('problems:toggle-verdict-filter');
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    // Clear all filters
    {
      key: 'Escape',
      description: 'Clear all filters',
      action: () => {
        const event = new CustomEvent('problems:clear-filters');
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    // Sort toggles
    {
      key: 'S R',
      description: 'Sort by rating',
      action: () => {
        const event = new CustomEvent('problems:sort', { detail: { field: 'rating' } });
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    {
      key: 'S N',
      description: 'Sort by name',
      action: () => {
        const event = new CustomEvent('problems:sort', { detail: { field: 'name' } });
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    {
      key: 'S S',
      description: 'Sort by solves',
      action: () => {
        const event = new CustomEvent('problems:sort', { detail: { field: 'solved' } });
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    // View toggles
    {
      key: '1',
      description: 'Switch to list view',
      action: () => {
        const event = new CustomEvent('problems:set-view', { detail: { view: 'list' } });
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    {
      key: '2',
      description: 'Switch to grid view',
      action: () => {
        const event = new CustomEvent('problems:set-view', { detail: { view: 'grid' } });
        window.dispatchEvent(event);
      },
      category: 'Problems',
    },
    // Navigation
    {
      key: 'G O',
      description: 'Go to Overview',
      action: () => requestNavigation('overview'),
      category: 'Problems',
    },
    {
      key: 'G C',
      description: 'Go to Contests',
      action: () => requestNavigation('contests'),
      category: 'Problems',
    },
  ], []);

  useEffect(() => {
    const unregister = registerShortcuts(shortcuts());
    return unregister;
  }, [registerShortcuts, shortcuts]);

  return null;
}