import { useKeyboardShortcuts } from '@/shared/hooks/useKeyboardShortcuts';
import { requestNavigation } from '@/app/navigation';
import { useCallback, useEffect } from 'react';

/**
 * Contests page specific keyboard shortcuts.
 */
export function ContestsShortcuts() {
  const { registerShortcuts } = useKeyboardShortcuts();

  const shortcuts = useCallback(() => [
    // Search/filter
    {
      key: '/',
      description: 'Focus contest search',
      action: () => {
        const searchInput = document.querySelector('input[placeholder*="Search contests"]') as HTMLInputElement;
        if (searchInput) searchInput.focus();
      },
      category: 'Contests',
    },
    // Filter by year
    {
      key: 'Y',
      description: 'Toggle year filter',
      action: () => {
        const event = new CustomEvent('contests:toggle-year-filter');
        window.dispatchEvent(event);
      },
      category: 'Contests',
    },
    // Filter by rating change
    {
      key: 'F',
      description: 'Toggle rating change filter',
      action: () => {
        const event = new CustomEvent('contests:toggle-rating-filter');
        window.dispatchEvent(event);
      },
      category: 'Contests',
    },
    // Clear filters
    {
      key: 'Escape',
      description: 'Clear all filters',
      action: () => {
        const event = new CustomEvent('contests:clear-filters');
        window.dispatchEvent(event);
      },
      category: 'Contests',
    },
    // Sort
    {
      key: 'S D',
      description: 'Sort by date',
      action: () => {
        const event = new CustomEvent('contests:sort', { detail: { field: 'date' } });
        window.dispatchEvent(event);
      },
      category: 'Contests',
    },
    {
      key: 'S R',
      description: 'Sort by rating change',
      action: () => {
        const event = new CustomEvent('contests:sort', { detail: { field: 'ratingChange' } });
        window.dispatchEvent(event);
      },
      category: 'Contests',
    },
    {
      key: 'S N',
      description: 'Sort by name',
      action: () => {
        const event = new CustomEvent('contests:sort', { detail: { field: 'name' } });
        window.dispatchEvent(event);
      },
      category: 'Contests',
    },
    // Navigate
    {
      key: 'G O',
      description: 'Go to Overview',
      action: () => requestNavigation('overview'),
      category: 'Contests',
    },
    {
      key: 'G P',
      description: 'Go to Problems',
      action: () => requestNavigation('problems'),
      category: 'Contests',
    },
  ], []);

  useEffect(() => {
    const unregister = registerShortcuts(shortcuts());
    return unregister;
  }, [registerShortcuts, shortcuts]);

  return null;
}