import { useKeyboardShortcuts } from '@/shared/hooks/useKeyboardShortcuts';
import { useTheme } from '@/shared/hooks/useTheme';
import { appearanceStore } from '@/shared/theme/appearance';
import { requestNavigation } from '@/app/navigation';
import { useCallback, useEffect } from 'react';

/**
 * Global keyboard shortcuts registration.
 * This component registers all global keyboard shortcuts for the application.
 */
export function GlobalShortcuts() {
  const { registerShortcuts } = useKeyboardShortcuts();
  const { theme, toggleTheme, setLightTheme, setDarkTheme } = useTheme();

  const globalShortcuts = useCallback(() => [
    // Search
    {
      key: '⌘+K',
      description: 'Focus search / Open search',
      action: () => {
        const searchInput = document.querySelector('input[placeholder*="Search"]') as HTMLInputElement;
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      },
      category: 'Global',
    },
    // Theme toggle
    {
      key: '⌘+T',
      description: 'Toggle theme (Light/Dark)',
      action: () => toggleTheme(),
      category: 'Global',
    },
    // Theme switch
    {
      key: '⌘+Shift+T',
      description: 'Switch theme (Light ↔ Dark)',
      action: () => {
        if (theme === 'dark') {
          setLightTheme();
        } else {
          setDarkTheme();
        }
      },
      category: 'Global',
    },
    // Atmosphere cycle
    {
      key: 'A',
      description: 'Cycle background atmosphere',
      action: () => appearanceStore.cycleAtmosphere(),
      category: 'Global',
    },
    // Motion cycle
    {
      key: 'M',
      description: 'Cycle motion level (Full/Subtle/Off)',
      action: () => appearanceStore.cycleMotion(),
      category: 'Global',
    },
    // Navigation
    {
      key: 'Alt+1',
      description: 'Go to Overview',
      action: () => requestNavigation('overview'),
      category: 'Global',
    },
    {
      key: 'Alt+2',
      description: 'Go to Problems',
      action: () => requestNavigation('problems'),
      category: 'Global',
    },
    {
      key: 'Alt+3',
      description: 'Go to Contests',
      action: () => requestNavigation('contests'),
      category: 'Global',
    },
    {
      key: 'Alt+4',
      description: 'Go to Activity/Heatmap',
      action: () => requestNavigation('heatmap'),
      category: 'Global',
    },
    {
      key: 'Alt+5',
      description: 'Go to Settings',
      action: () => requestNavigation('settings'),
      category: 'Global',
    },
    {
      key: 'Alt+6',
      description: 'Go to Friends',
      action: () => requestNavigation('friends'),
      category: 'Global',
    },
    {
      key: 'Alt+7',
      description: 'Go to Solving',
      action: () => requestNavigation('solving'),
      category: 'Global',
    },
    {
      key: 'Alt+8',
      description: 'Go to Consistency',
      action: () => requestNavigation('consistency'),
      category: 'Global',
    },
    // Vim-style scroll navigation
    {
      key: 'J',
      description: 'Scroll down (vim-style)',
      action: () => window.scrollBy({ top: 60, behavior: 'smooth' }),
      category: 'Global',
    },
    {
      key: 'K',
      description: 'Scroll up (vim-style)',
      action: () => window.scrollBy({ top: -60, behavior: 'smooth' }),
      category: 'Global',
    },
    {
      key: 'G G',
      description: 'Scroll to top (gg)',
      action: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
      category: 'Global',
    },
    {
      key: 'Shift+G',
      description: 'Scroll to bottom (G)',
      action: () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }),
      category: 'Global',
    },
    // Half-page scroll
    {
      key: 'D',
      description: 'Scroll down half page (Ctrl+d)',
      action: () => window.scrollBy({ top: window.innerHeight / 2, behavior: 'smooth' }),
      category: 'Global',
    },
    {
      key: 'U',
      description: 'Scroll up half page (Ctrl+u)',
      action: () => window.scrollBy({ top: -window.innerHeight / 2, behavior: 'smooth' }),
      category: 'Global',
    },
    // Shortcuts help
    {
      key: 'Shift+?',
      description: 'Show keyboard shortcuts help',
      action: () => {
        window.dispatchEvent(new CustomEvent('cf-tracker:shortcuts-help'));
      },
      category: 'Global',
    },
    // Logout
    {
      key: '⌘+Shift+L',
      description: 'Logout / Clear current user',
      action: () => {
        const logoutEvent = new CustomEvent('cf-tracker:logout');
        window.dispatchEvent(logoutEvent);
      },
      category: 'Global',
    },
    // Refresh data
    {
      key: '⌘+R',
      description: 'Refresh current user data',
      action: () => {
        const refreshEvent = new CustomEvent('cf-tracker:refresh');
        window.dispatchEvent(refreshEvent);
      },
      category: 'Global',
    },
    // Command palette (enhanced search)
    {
      key: '⌘+Shift+K',
      description: 'Open command palette',
      action: () => {
        const event = new CustomEvent('cf-tracker:command-palette');
        window.dispatchEvent(event);
      },
      category: 'Global',
    },
    // Toggle sidebar
    {
      key: '⌘+B',
      description: 'Toggle sidebar',
      action: () => {
        const event = new CustomEvent('cf-tracker:toggle-sidebar');
        window.dispatchEvent(event);
      },
      category: 'Global',
    },
    // Copy current URL
    {
      key: '⌘+Shift+C',
      description: 'Copy current page URL',
      action: () => {
        navigator.clipboard.writeText(window.location.href);
        // Could show a toast notification here
      },
      category: 'Global',
    },
  ], [theme, toggleTheme, setLightTheme, setDarkTheme]);

  useEffect(() => {
    const unregister = registerShortcuts(globalShortcuts());
    return unregister;
  }, [registerShortcuts, globalShortcuts]);

  return null;
}