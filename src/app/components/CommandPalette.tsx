import { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/shared/lib/utils';
import {
  Search, Command, Keyboard, RefreshCw,
  Moon, Sun, Layers, Settings, BarChart2, Trophy,
  Calendar, Flame, Users, HelpCircle, Copy, ChevronLeft,
  Target, Activity
} from 'lucide-react';
import { useTheme } from '@/shared/hooks/useTheme';
import { appearanceStore } from '@/shared/theme/appearance';
import { requestNavigation, type Page } from '@/app/navigation';

interface CommandItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: React.ReactNode;
  action: () => void;
  shortcut?: string;
  category: string;
}

const NAVIGATION_COMMANDS: Array<{ id: string; title: string; description: string; page: Page; icon: React.ReactNode; shortcut: string }> = [
  { id: 'nav-overview', title: 'Go to Overview', description: 'Navigate to the overview dashboard', page: 'overview', icon: <BarChart2 className="w-5 h-5" />, shortcut: 'Alt+1' },
  { id: 'nav-solving', title: 'Go to Solving', description: 'View problem solving statistics', page: 'solving', icon: <Target className="w-5 h-5" />, shortcut: 'Alt+7' },
  { id: 'nav-consistency', title: 'Go to Consistency', description: 'View consistency and activity statistics', page: 'consistency', icon: <Activity className="w-5 h-5" />, shortcut: 'Alt+8' },
  { id: 'nav-problems', title: 'Go to Problems', description: 'View solved/attempted problems', page: 'problems', icon: <Trophy className="w-5 h-5" />, shortcut: 'Alt+2' },
  { id: 'nav-contests', title: 'Go to Contests', description: 'View contest history', page: 'contests', icon: <Calendar className="w-5 h-5" />, shortcut: 'Alt+3' },
  { id: 'nav-heatmap', title: 'Go to Activity', description: 'View submission heatmap', page: 'heatmap', icon: <Flame className="w-5 h-5" />, shortcut: 'Alt+4' },
  { id: 'nav-settings', title: 'Go to Settings', description: 'Open settings', page: 'settings', icon: <Settings className="w-5 h-5" />, shortcut: 'Alt+5' },
  { id: 'nav-friends', title: 'Go to Friends', description: 'Manage the application-level friend list', page: 'friends', icon: <Users className="w-5 h-5" />, shortcut: 'Alt+6' },
];

export function CommandPalette({ initiallyOpen = false, onClose }: { initiallyOpen?: boolean; onClose?: () => void }) {
  const { theme, toggleTheme, setLightTheme, setDarkTheme } = useTheme();
  const [isOpen, setIsOpen] = useState(initiallyOpen);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const open = useCallback(() => {
    setIsOpen(true);
    setQuery('');
    setSelectedIndex(0);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    setQuery('');
    setSelectedIndex(0);
    onClose?.();
  }, [onClose]);

  const allCommands = useMemo((): CommandItem[] => {
    const navigation: CommandItem[] = NAVIGATION_COMMANDS.map(cmd => ({
      id: cmd.id,
      title: cmd.title,
      description: cmd.description,
      keywords: [cmd.page, cmd.title.toLowerCase()],
      icon: cmd.icon,
      action: () => requestNavigation(cmd.page),
      shortcut: cmd.shortcut,
      category: 'Navigation',
    }));

    return [
      ...navigation,
      { id: 'theme-toggle', title: 'Toggle Theme', description: 'Switch between light and dark', keywords: ['theme', 'dark', 'light', 'toggle'], icon: theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />, action: toggleTheme, shortcut: '⌘+T', category: 'Theme' },
      { id: 'theme-switch', title: 'Switch Theme', description: 'Set the opposite of the current theme', keywords: ['theme', 'switch', 'light', 'dark'], icon: <RefreshCw className="w-5 h-5" />, action: () => { if (theme === 'dark') { setLightTheme(); } else { setDarkTheme(); } }, shortcut: '⌘+Shift+T', category: 'Theme' },
      { id: 'atmosphere-cycle', title: 'Cycle Atmosphere', description: 'Move to the next background atmosphere', keywords: ['atmosphere', 'background', 'meridian', 'strata', 'blueprint', 'nebula', 'contour', 'void'], icon: <Layers className="w-5 h-5" />, action: () => appearanceStore.cycleAtmosphere(), shortcut: 'A', category: 'Appearance' },
      { id: 'motion-cycle', title: 'Cycle Motion', description: 'Move to the next motion level (Full/Subtle/Off)', keywords: ['motion', 'animation', 'full', 'subtle', 'off'], icon: <Activity className="w-5 h-5" />, action: () => appearanceStore.cycleMotion(), shortcut: 'M', category: 'Appearance' },

      { id: 'refresh', title: 'Refresh Data', description: 'Reload current user data', keywords: ['refresh', 'reload', 'update'], icon: <RefreshCw className="w-5 h-5" />, action: () => window.dispatchEvent(new CustomEvent('cf-tracker:refresh')), shortcut: '⌘+R', category: 'Actions' },
      { id: 'logout', title: 'Logout', description: 'Clear current user session', keywords: ['logout', 'sign out', 'exit'], icon: <ChevronLeft className="w-5 h-5" />, action: () => window.dispatchEvent(new CustomEvent('cf-tracker:logout')), shortcut: '⌘+Shift+L', category: 'Actions' },
      { id: 'copy-url', title: 'Copy Page URL', description: 'Copy current page link to clipboard', keywords: ['copy', 'url', 'link', 'share'], icon: <Copy className="w-5 h-5" />, action: () => navigator.clipboard.writeText(window.location.href), shortcut: '⌘+Shift+C', category: 'Actions' },

      { id: 'help', title: 'Show Keyboard Shortcuts', description: 'Open shortcuts reference', keywords: ['help', 'shortcuts', 'keys', 'keyboard'], icon: <HelpCircle className="w-5 h-5" />, action: () => window.dispatchEvent(new CustomEvent('cf-tracker:shortcuts-help')), shortcut: 'Shift+?', category: 'Help' },

      { id: 'scroll-down', title: 'Scroll Down', description: 'Scroll down (vim: j)', keywords: ['scroll', 'down', 'vim', 'j'], icon: <ChevronLeft className="w-5 h-5 rotate-90" />, action: () => window.scrollBy({ top: 60, behavior: 'smooth' }), shortcut: 'J', category: 'Vim Navigation' },
      { id: 'scroll-up', title: 'Scroll Up', description: 'Scroll up (vim: k)', keywords: ['scroll', 'up', 'vim', 'k'], icon: <ChevronLeft className="w-5 h-5 -rotate-90" />, action: () => window.scrollBy({ top: -60, behavior: 'smooth' }), shortcut: 'K', category: 'Vim Navigation' },
      { id: 'scroll-top', title: 'Scroll to Top', description: 'Scroll to top of page (vim: gg)', keywords: ['scroll', 'top', 'vim', 'gg'], icon: <ChevronLeft className="w-5 h-5 -rotate-90" />, action: () => window.scrollTo({ top: 0, behavior: 'smooth' }), shortcut: 'GG', category: 'Vim Navigation' },
      { id: 'scroll-bottom', title: 'Scroll to Bottom', description: 'Scroll to bottom of page (vim: G)', keywords: ['scroll', 'bottom', 'vim', 'g'], icon: <ChevronLeft className="w-5 h-5 rotate-90" />, action: () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), shortcut: 'G', category: 'Vim Navigation' },
    ];
  }, [theme, toggleTheme, setLightTheme, setDarkTheme]);

  const filteredCommands = useMemo(() => {
    if (!query) return allCommands;
    const q = query.toLowerCase();
    return allCommands.filter(cmd =>
      cmd.title.toLowerCase().includes(q) ||
      cmd.description.toLowerCase().includes(q) ||
      cmd.keywords.some(k => k.toLowerCase().includes(q)) ||
      cmd.category.toLowerCase().includes(q)
    );
  }, [allCommands, query]);

  const groupedFiltered = useMemo(() => {
    const groups: Record<string, CommandItem[]> = {};
    filteredCommands.forEach(cmd => {
      if (!groups[cmd.category]) groups[cmd.category] = [];
      groups[cmd.category].push(cmd);
    });
    return groups;
  }, [filteredCommands]);

  const categoriesFiltered = Object.keys(groupedFiltered).sort();
  const flatFiltered = categoriesFiltered.flatMap(cat => groupedFiltered[cat]);
  const visibleSelectedIndex = Math.min(selectedIndex, Math.max(flatFiltered.length - 1, 0));

  // The palette is opened by the global shortcut handler via this event.
  useEffect(() => {
    const handleOpen = () => open();
    window.addEventListener('cf-tracker:command-palette', handleOpen);
    return () => window.removeEventListener('cf-tracker:command-palette', handleOpen);
  }, [open]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(i => Math.min(i + 1, flatFiltered.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(i => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = flatFiltered[visibleSelectedIndex];
        if (selected) {
          selected.action();
          close();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, close, flatFiltered, visibleSelectedIndex]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 p-4" role="dialog" aria-modal="true" aria-labelledby="palette-title">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in-0 duration-200" onClick={close} aria-hidden="true" />
      <div className="relative w-full max-w-2xl animate-in zoom-in-95 fade-in-0 duration-200 glass-strong rounded-2xl border border-[rgb(var(--card-border))] shadow-2xl overflow-hidden">
        <h2 id="palette-title" className="sr-only">Command palette</h2>
        <div className="flex items-center gap-3 p-4 border-b border-[rgb(var(--card-border))]">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[rgb(var(--primary))] to-[rgb(var(--accent))] flex items-center justify-center flex-shrink-0">
            <Command className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <label htmlFor="palette-input" className="sr-only">Command palette search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[rgb(var(--muted-foreground))]" aria-hidden="true" />
              <input
                id="palette-input"
                type="text"
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder="Type a command or search..."
                className="w-full pl-10 pr-4 py-2.5 bg-[rgb(var(--background))] border border-[rgb(var(--card-border))] rounded-xl text-[rgb(var(--foreground))] placeholder-[rgb(var(--muted-foreground))] focus:outline-none focus:border-[rgb(var(--primary))] focus:ring-2 focus:ring-[rgb(var(--primary))]/20 transition-all"
                autoFocus
              />
              <Keyboard className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[rgb(var(--muted-foreground))]" aria-hidden="true" />
            </div>
          </div>
          <div className="text-right text-xs text-[rgb(var(--muted-foreground))]">
            {flatFiltered.length} command{flatFiltered.length !== 1 ? 's' : ''}
          </div>
        </div>

        <div className="max-h-[60vh] overflow-y-auto">
          {categoriesFiltered.length === 0 ? (
            <div className="p-8 text-center text-[rgb(var(--muted-foreground))]">
              <Search className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-lg">No commands found</p>
              <p className="text-sm mt-1">Try a different search term</p>
            </div>
          ) : (
            categoriesFiltered.map(category => (
              <div key={category} className="border-t border-[rgb(var(--card-border))] first:border-0">
                <div className="px-4 py-2 text-xs font-semibold text-[rgb(var(--muted-foreground))] uppercase tracking-wider bg-[rgb(var(--secondary))]/50">
                  {category}
                </div>
                {groupedFiltered[category].map(cmd => {
                  const globalIdx = flatFiltered.indexOf(cmd);
                  const isSelected = globalIdx === visibleSelectedIndex;
                  return (
                    <button
                      key={cmd.id}
                      onClick={() => { cmd.action(); close(); }}
                      onMouseEnter={() => setSelectedIndex(globalIdx)}
                      className={cn(
                        'w-full px-4 py-3 flex items-center gap-3 text-left transition-colors group',
                        isSelected && 'bg-[rgb(var(--primary))]/10'
                      )}
                      style={{ backgroundColor: isSelected ? 'rgb(var(--primary)/0.1)' : 'transparent' }}
                    >
                      <div className="w-10 h-10 rounded-xl bg-[rgb(var(--secondary))] flex items-center justify-center flex-shrink-0 group-hover:bg-[rgb(var(--primary))]/20 transition-colors">
                        {cmd.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-[rgb(var(--foreground))] truncate">{cmd.title}</p>
                        <p className="text-xs text-[rgb(var(--muted-foreground))] truncate">{cmd.description}</p>
                      </div>
                      {cmd.shortcut && (
                        <kbd className="px-2 py-1 rounded text-xs font-mono font-semibold bg-[rgb(var(--background))] border border-[rgb(var(--card-border))] text-[rgb(var(--muted-foreground))] group-hover:text-[rgb(var(--primary))] transition-colors">
                          {cmd.shortcut}
                        </kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-3 border-t border-[rgb(var(--card-border))] flex items-center justify-between text-xs text-[rgb(var(--muted-foreground))]">
          <span>↑↓ navigate • ⏎ select • Esc close</span>
          <span>⌘⇧K to open</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
