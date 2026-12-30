import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';
import { onOpenAuthDialog } from '@/shared/events/authDialogEvents';

const AuthDialog = lazy(() => import('@/features/account/components/AuthDialog').then(({ AuthDialog: dialog }) => ({ default: dialog })));

function LoadingSignIn({ onCancel }: { onCancel: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCancel(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);
  return <div className="fixed bottom-4 right-4 z-50 rounded-lg bg-[rgb(var(--card))] p-4">
    <p role="status">Opening sign in…</p><button type="button" className="underline" onClick={onCancel}>Cancel</button>
  </div>;
}

/** Keep the sign-in trigger available while loading the account form on demand. */
export function DeferredAuthDialog() {
  const [requested, setRequested] = useState(() => new URLSearchParams(window.location.search).get('signin') === '1');
  const requestedRef = useRef(requested);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => onOpenAuthDialog(() => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRequested(true);
  }), []);

  const cancel = useCallback(() => {
    requestedRef.current = false;
    setRequested(false);
    opener.current?.focus();
    opener.current = null;
  }, []);
  const takeOpener = useCallback(() => {
    const current = opener.current;
    opener.current = null;
    return current;
  }, []);

  return requested ? <ErrorBoundary fallback={<div role="alert" className="fixed bottom-4 right-4 z-50 space-y-2 rounded-lg bg-[rgb(var(--card))] p-4">
    <p>Sign in could not be loaded.</p>
    <button type="button" className="mr-3 underline" onClick={cancel}>Close</button>
    <button type="button" className="underline" onClick={() => window.location.reload()}>Reload page</button>
  </div>}>
    <Suspense fallback={<LoadingSignIn onCancel={cancel} />}>
      <AuthDialog initiallyOpen takeInitialOpener={takeOpener} />
    </Suspense>
  </ErrorBoundary> : null;
}
