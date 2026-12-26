import { useState } from 'react';
import { useMotionPolicy } from '@/shared/hooks/useMotionPolicy';

/** Keep equivalent polling responses stable and accept actual data changes. */
export function useChartMotion<T>(incoming: T) {
  const signature = JSON.stringify(incoming);
  const [previous, setPrevious] = useState(() => ({ signature, data: incoming }));
  if (previous.signature !== signature) {
    setPrevious({ signature, data: incoming });
  }
  const { level, duration } = useMotionPolicy();
  return { data: previous.signature === signature ? previous.data : incoming, animated: level !== 'off', duration: duration('chart') };
}
