import { useId } from 'react';

/**
 * A DOM-id-safe unique suffix for SVG defs.
 *
 * React's `useId()` returns strings such as `:r7:` - the colons are legal in an
 * HTML id but break a CSS selector inside `url(#id)`, so they are sanitised here.
 * Every chart uses this instead of a hard-coded gradient id, which is what stops
 * two charts on the same page from sharing (and corrupting) one another's defs.
 */
export function useChartIds(prefix: string): string {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9]/g, '-');
  return `${prefix}-${safeId}`;
}
