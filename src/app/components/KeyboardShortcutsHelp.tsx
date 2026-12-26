import { useKeyboardShortcuts } from '@/shared/hooks/useKeyboardShortcuts';
import { cn } from '@/shared/lib/utils';
import { Keyboard, X, HelpCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useState, useEffect, useCallback, useMemo } from 'react';

export function KeyboardShortcutsHelp() {
  const { getShortcutsByCategory, getAllCategories } = useKeyboardShortcuts();
  const [isOpen, setIsOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('Global');

  const categories = useMemo(() => getAllCategories(), [getAllCategories]);
  const shortcuts = useMemo(() => getShortcutsByCategory(activeCategory), [getShortcutsByCategory, activeCategory]);

  const open = useCallback(() => setIsOpen(true), []);
  const toggleOpen = useCallback(() => setIsOpen(prev => !prev), []);
  const close = useCallback(() => setIsOpen(false), []);

  // Open with ? key (Shift+/)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === '?' && event.shiftKey) {
        event.preventDefault();
        toggleOpen();
      }
      if (event.key === 'Escape') {
        close();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('cf-tracker:shortcuts-help', open);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('cf-tracker:shortcuts-help', open);
    };
  }, [toggleOpen, close, open]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in-0 duration-200"
        onClick={close}
        aria-hidden="true"
      />

      {/* Modal */}
      <div className="relative w-full max-w-3xl max-h-[85vh] overflow-hidden glass-strong rounded-2xl border border-[rgb(var(--card-border))] shadow-2xl animate-in zoom-in-95 fade-in-0 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-[rgb(var(--card-border))]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[rgb(var(--primary))] to-[rgb(var(--accent))] flex items-center justify-center">
              <Keyboard className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="shortcuts-title" className="text-xl font-bold text-[rgb(var(--foreground))]">
                Keyboard Shortcuts
              </h2>
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                Press <kbd className="px-1.5 py-0.5 bg-[rgb(var(--secondary))] rounded text-[rgb(var(--muted-foreground))] font-mono text-xs">?</kbd> to toggle
              </p>
            </div>
          </div>
          <button
            onClick={close}
            className="p-2 rounded-xl hover:bg-[rgb(var(--secondary))] transition-colors text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))]"
            aria-label="Close shortcuts help"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Category tabs */}
          <div className="flex flex-wrap gap-2 mb-6" role="tablist">
            {categories.map(category => (
              <button
                key={category}
                role="tab"
                aria-selected={activeCategory === category}
                onClick={() => setActiveCategory(category)}
                className={cn(
                  'px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200',
                  activeCategory === category
                    ? 'bg-[rgb(var(--primary))] text-white shadow-[0_0_20px_rgb(var(--primary)/0.3)]'
                    : 'bg-[rgb(var(--secondary))] text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))]'
                )}
              >
                {category}
              </button>
            ))}
          </div>

          {/* Shortcuts list */}
          <div className="space-y-3" role="tabpanel" aria-labelledby={activeCategory}>
            {shortcuts.map((shortcut, index) => (
              <div
                key={`${shortcut.category}-${shortcut.key}-${index}`}
                className="flex items-center justify-between p-4 rounded-xl bg-[rgb(var(--secondary))]/50 hover:bg-[rgb(var(--secondary))] transition-colors group"
              >
                <div className="flex items-center gap-4">
                  <HelpCircle className="w-5 h-5 text-[rgb(var(--muted-foreground))] group-hover:text-[rgb(var(--primary))] transition-colors flex-shrink-0" />
                  <span className="text-[rgb(var(--foreground))] font-medium">{shortcut.description}</span>
                </div>
                <kbd className={cn(
                  'px-3 py-1.5 rounded-lg font-mono text-xs font-semibold border border-[rgb(var(--card-border))]',
                  'bg-[rgb(var(--background))] text-[rgb(var(--foreground))]',
                  'shadow-sm group-hover:shadow-md transition-shadow'
                )}>
                  {shortcut.key}
                </kbd>
              </div>
            ))}
          </div>

          {shortcuts.length === 0 && (
            <div className="text-center py-12 text-[rgb(var(--muted-foreground))]">
              <Keyboard className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p>No shortcuts in this category</p>
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div className="px-6 py-4 border-t border-[rgb(var(--card-border))] text-center">
          <p className="text-xs text-[rgb(var(--muted-foreground))]">
            Shortcuts don't work when typing in inputs or textareas
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}