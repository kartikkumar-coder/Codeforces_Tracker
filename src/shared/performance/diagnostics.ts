/** Optional, anonymous document-level performance measurements. */
export const PERFORMANCE_CONSENT_KEY = 'cf-tracker-performance-consent-v1';
export const PERFORMANCE_CONSENT_EVENT = 'cf-tracker:performance-consent';
export type PerformanceRoute = 'home' | 'practice' | 'overview' | 'solving' | 'consistency'
  | 'activity' | 'problems' | 'solve' | 'contests' | 'friends' | 'settings' | 'pricing'
  | 'privacy' | 'support' | 'topics' | 'recovery';
type MetricName = 'LCP' | 'INP' | 'CLS';

export function performanceRoute(path: string): PerformanceRoute | null {
  const normalized = path.replace(/\/+$/, '') || '/';
  if (normalized === '/') return 'home';
  if (/^\/solve(?:\/|$)/.test(normalized)) return 'solve';
  if (/^\/topics(?:\/|$)/.test(normalized)) return 'topics';
  const routes: Record<string, PerformanceRoute> = {
    '/practice': 'practice', '/overview': 'overview', '/solving': 'solving',
    '/consistency': 'consistency', '/heatmap': 'activity', '/problems': 'problems',
    '/contests': 'contests', '/friends': 'friends', '/settings': 'settings',
    '/pricing': 'pricing', '/privacy': 'privacy', '/support': 'support', '/reset-password': 'recovery',
  };
  return routes[normalized] ?? null;
}

export function performanceConsent(): boolean {
  try { return window.localStorage.getItem(PERFORMANCE_CONSENT_KEY) === 'yes'; } catch { return false; }
}

export function setPerformanceConsent(enabled: boolean): boolean {
  try {
    if (enabled) window.localStorage.setItem(PERFORMANCE_CONSENT_KEY, 'yes');
    else window.localStorage.removeItem(PERFORMANCE_CONSENT_KEY);
    window.dispatchEvent(new Event(PERFORMANCE_CONSENT_EVENT));
    return true;
  } catch { return false; }
}

let started = false;
let sent = false;
let route: PerformanceRoute | null = null;
const metrics: Partial<Record<MetricName, number>> = {};

async function startObservers(): Promise<void> {
  if (started || !performanceConsent()) return;
  route = performanceRoute(window.location.pathname);
  if (!route) return;
  started = true;
  try {
    const vitals = await import('web-vitals');
    if (!performanceConsent()) { started = false; return; }
    const collect = (metric: { name: string; value: number }) => {
      if ((metric.name === 'LCP' || metric.name === 'INP' || metric.name === 'CLS')
        && Number.isFinite(metric.value) && metric.value >= 0) metrics[metric.name] = metric.value;
    };
    vitals.onLCP(collect);
    vitals.onINP(collect);
    vitals.onCLS(collect);
    const flush = () => {
      // Web Vitals finalizes its observers on visibility changes first.
      queueMicrotask(() => {
        if (sent || !route || !performanceConsent()) return;
        const bounded = Object.fromEntries(Object.entries(metrics).filter(([name, value]) =>
          value !== undefined && value <= (name === 'CLS' ? 20 : 60000)));
        if (!Object.keys(bounded).length) return;
        sent = true;
        const width = window.innerWidth;
        void fetch('/api/general/performance', {
          method: 'POST', credentials: 'omit', cache: 'no-store', keepalive: true,
          referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ route, device: width < 640 ? 'small' : width < 1024 ? 'medium' : 'large',
            consent: true, metrics: bounded }),
        }).catch(() => undefined);
      });
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
  } catch { started = false; }
}

/** Install once for the document. No observer or request runs without consent. */
export function initializePerformanceDiagnostics(): void {
  void startObservers();
  window.addEventListener(PERFORMANCE_CONSENT_EVENT, () => { void startObservers(); });
  window.addEventListener('storage', event => {
    if (event.key === PERFORMANCE_CONSENT_KEY || event.key === null) void startObservers();
  });
}
