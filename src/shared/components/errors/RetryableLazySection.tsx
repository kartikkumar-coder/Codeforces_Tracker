import { createElement, lazy, Suspense, useRef, useState, type ComponentType } from 'react';
import { AsyncErrorBoundary } from '@/shared/components/errors/AsyncErrorBoundary';

interface RetryableLazySectionProps<P extends object> {
  load: () => Promise<{ default: ComponentType<P> }>;
  componentProps: P;
  label: string;
}

/** Recreate React.lazy on retry because it caches rejected imports. */
export function RetryableLazySection<P extends object>({ load, componentProps, label }: RetryableLazySectionProps<P>) {
  const [Loaded, setLoaded] = useState(() => lazy(load));
  const [attempt, setAttempt] = useState(0);
  const section = useRef<HTMLDivElement>(null);
  const retry = () => {
    section.current?.focus();
    setLoaded(() => lazy(load));
    setAttempt(current => current + 1);
  };
  return <div ref={section} role="group" aria-label={label} tabIndex={-1} className="focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
    <AsyncErrorBoundary key={attempt} fallback={<div role="alert" className="space-y-2 text-sm">
    <p>{label} could not be loaded. The rest of this workspace remains available.</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="min-h-11 underline text-[rgb(var(--primary))]" onClick={retry}>Retry {label.toLowerCase()}</button>
      <button type="button" className="min-h-11 underline text-[rgb(var(--primary))]" onClick={() => window.location.reload()}>Reload page</button>
    </div>
    <p className="text-[rgb(var(--muted-foreground))]">Reloading may discard changes held only in this tab.</p>
  </div>}>
    <Suspense fallback={<p role="status">Loading {label.toLowerCase()}…</p>}>
      {createElement(Loaded as ComponentType<P>, componentProps)}
    </Suspense>
    </AsyncErrorBoundary>
  </div>;
}
