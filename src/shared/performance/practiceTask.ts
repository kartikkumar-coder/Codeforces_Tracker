/** Separate, optional consent for anonymous Practice readiness timings. */
export const PRACTICE_TASK_CONSENT_KEY = 'cf-tracker-practice-task-consent-v1';
export const PRACTICE_TASK_CONSENT_EVENT = 'cf-tracker:practice-task-consent';
export type PracticeTaskOutcome = 'ready' | 'unavailable';

export function practiceTaskConsent(): boolean {
  try { return window.localStorage.getItem(PRACTICE_TASK_CONSENT_KEY) === 'yes'; } catch { return false; }
}

export function setPracticeTaskConsent(enabled: boolean): boolean {
  try {
    if (enabled) window.localStorage.setItem(PRACTICE_TASK_CONSENT_KEY, 'yes');
    else window.localStorage.removeItem(PRACTICE_TASK_CONSENT_KEY);
    window.dispatchEvent(new Event(PRACTICE_TASK_CONSENT_EVENT));
    return true;
  } catch { return false; }
}

/** At most one bounded sample per completed visit. No profile or URL is sent. */
export function sendPracticeTaskTiming(outcome: PracticeTaskOutcome, elapsed: number): void {
  if (!practiceTaskConsent() || !Number.isFinite(elapsed) || elapsed < 0 || elapsed > 60_000) return;
  const metric = outcome === 'ready' ? 'PRACTICE_READY' : 'PRACTICE_UNAVAILABLE';
  const width = window.innerWidth;
  void fetch('/api/general/performance', {
    method: 'POST', credentials: 'omit', cache: 'no-store', keepalive: true,
    referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ route: 'practice', device: width < 640 ? 'small' : width < 1024 ? 'medium' : 'large',
      consent: true, task_consent: true, metrics: { [metric]: elapsed } }),
  }).catch(() => undefined);
}
