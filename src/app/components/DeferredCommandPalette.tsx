import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';

const CommandPalette = lazy(() => import('@/app/components/CommandPalette').then(({ CommandPalette: palette }) => ({ default: palette })));

/** Load the command list on first use while retaining the opening shortcut. */
export function DeferredCommandPalette() {
  const [requested, setRequested] = useState(false);
  const requestedRef = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    requestedRef.current = false;
    setRequested(false);
    if (opener.current?.isConnected) opener.current.focus();
    opener.current = null;
  }, []);

  useEffect(() => {
    const open = () => {
      if (requestedRef.current) return;
      requestedRef.current = true;
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setRequested(true);
    };
    window.addEventListener('cf-tracker:command-palette', open);
    return () => window.removeEventListener('cf-tracker:command-palette', open);
  }, []);

  useEffect(() => {
    if (!requested) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [requested, close]);

  return requested ? <ErrorBoundary fallback={<div role="alert" className="fixed bottom-4 right-4 z-50 space-y-2 rounded-lg bg-[rgb(var(--card))] p-4">
    <p>The command palette could not be loaded.</p>
    <button type="button" className="mr-3 underline" onClick={() => window.location.reload()}>Reload page</button>
    <button type="button" className="underline" onClick={close}>Close</button>
  </div>}>
    <Suspense fallback={<p role="status" className="fixed bottom-4 right-4 z-50 rounded-lg bg-[rgb(var(--card))] p-3">Opening command palette…</p>}>
      <CommandPalette initiallyOpen onClose={close} />
    </Suspense>
  </ErrorBoundary> : null;
}
