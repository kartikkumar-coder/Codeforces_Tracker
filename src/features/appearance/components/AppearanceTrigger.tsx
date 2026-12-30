import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Palette } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';

const AppearancePanel = lazy(() => import('@/features/appearance/components/AppearancePanel')
  .then(({ AppearancePanel: panel }) => ({ default: panel })));

const PANEL_MAX_WIDTH = 384;
const VIEWPORT_GUTTER = 12;

export function AppearanceTrigger() {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;

    const measure = () => setRect(triggerRef.current?.getBoundingClientRect() ?? null);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  const compact = window.innerWidth < 640;
  const width = compact
    ? window.innerWidth - VIEWPORT_GUTTER * 2
    : Math.min(PANEL_MAX_WIDTH, window.innerWidth - VIEWPORT_GUTTER * 2);
  const left = compact
    ? VIEWPORT_GUTTER
    : rect
      ? Math.max(VIEWPORT_GUTTER, Math.min(rect.right - width, window.innerWidth - width - VIEWPORT_GUTTER))
      : VIEWPORT_GUTTER;
  const top = rect ? rect.bottom + 8 : VIEWPORT_GUTTER;
  const maxHeight = Math.max(0, window.innerHeight - top - VIEWPORT_GUTTER);

  return (
    <>
      <Button
        ref={triggerRef}
        variant="glass"
        size="sm"
        className="size-11 shrink-0 p-0"
        aria-label="Appearance"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(previous => !previous)}
      >
        <Palette className="h-5 w-5" aria-hidden="true" />
      </Button>

      {open && createPortal(
        <div
          ref={panelRef}
          role="group"
          aria-label="Appearance"
          className="glass-premium fixed z-50 overflow-y-auto rounded-2xl border border-[rgb(var(--card-border))]/60 p-4 shadow-xl"
          style={{ top, left, width, maxHeight }}
        >
          <h2 className="mb-4 text-base font-semibold text-[rgb(var(--foreground))]">Appearance</h2>
          <ErrorBoundary fallback={<div role="alert" className="space-y-2 text-sm">
            <p>Appearance controls could not be loaded. Your current settings are unchanged.</p>
            <button type="button" className="mr-3 underline" onClick={() => { setOpen(false); triggerRef.current?.focus(); }}>Close</button>
            <button type="button" className="underline" onClick={() => window.location.reload()}>Reload page</button>
          </div>}>
            <Suspense fallback={<p role="status">Loading appearance controls…</p>}><AppearancePanel /></Suspense>
          </ErrorBoundary>
        </div>,
        document.body
      )}
    </>
  );
}
