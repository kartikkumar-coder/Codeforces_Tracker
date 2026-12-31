import { useEffect, useRef, useState, type ComponentType } from 'react';
import { RetryableLazySection } from '@/shared/components/errors/RetryableLazySection';

interface Props<P extends object> {
  label: string;
  anchorId: string;
  force?: boolean;
  load: () => Promise<{ default: ComponentType<P> }>;
  componentProps: P;
}

/** Load secondary Practice tools near the viewport, or immediately for a link or draft. */
export function DeferredPracticeSection<P extends object>({ label, anchorId, force = false, load, componentProps }: Props<P>) {
  const section = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [requested, setRequested] = useState(() => force || typeof IntersectionObserver === 'undefined'
    || window.location.hash === '#' + anchorId);

  useEffect(() => {
    if (requested || force) return;
    const reveal = () => {
      if (window.location.hash === '#' + anchorId) setRequested(true);
    };
    window.addEventListener('hashchange', reveal);
    reveal();
    if (typeof IntersectionObserver === 'undefined' || !section.current) {
      return () => window.removeEventListener('hashchange', reveal);
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      if (document.activeElement === button.current) section.current?.focus({ preventScroll: true });
      setRequested(true);
      observer.disconnect();
    }, { rootMargin: '300px' });
    observer.observe(section.current);
    return () => { observer.disconnect(); window.removeEventListener('hashchange', reveal); };
  }, [anchorId, force, requested]);

  // Once a draft opens the section, keep it mounted after the draft closes.
  if (force && !requested) setRequested(true);

  return <div ref={section} tabIndex={-1} role="group" aria-label={label}
    className="focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
    {requested || force ? <RetryableLazySection label={label} load={load} componentProps={componentProps} /> :
      <div id={anchorId} className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
        <button ref={button} type="button" className="min-h-11 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
          onClick={() => { section.current?.focus({ preventScroll: true }); setRequested(true); }}>
          Load {label.toLowerCase()}
        </button>
      </div>}
  </div>;
}
