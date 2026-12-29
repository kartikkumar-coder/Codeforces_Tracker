import { useEffect, useRef, useState } from 'react';
import { PRACTICE_TASK_CONSENT_EVENT, PRACTICE_TASK_CONSENT_KEY, practiceTaskConsent,
  sendPracticeTaskTiming } from '@/shared/performance/practiceTask';

/** Measure a new full-plan recommendation once per Practice mount. */
export function usePracticeTaskMeasurement(state: 'pending' | 'ready' | 'unavailable' | 'skip'): void {
  const [started] = useState(() => practiceTaskConsent() ? performance.now() : null);
  const finished = useRef(false);
  useEffect(() => {
    if (started === null) return;
    const check = () => { if (!practiceTaskConsent()) finished.current = true; };
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key === PRACTICE_TASK_CONSENT_KEY) check();
    };
    window.addEventListener(PRACTICE_TASK_CONSENT_EVENT, check);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(PRACTICE_TASK_CONSENT_EVENT, check);
      window.removeEventListener('storage', storage);
    };
  }, [started]);
  useEffect(() => {
    if (started === null || finished.current || state === 'pending') return;
    finished.current = true;
    if (state !== 'skip') sendPracticeTaskTiming(state, Math.round(performance.now() - started));
  }, [started, state]);
}
