import { CATALOG_CONSENT_EVENT, CATALOG_CONSENT_KEY, catalogConsent } from './catalogConsent';

type CacheResult = 'CLIENT' | 'SHARED' | 'HIT' | 'MISS' | 'STALE' | 'UNKNOWN';
type CatalogMetrics = Record<string, number>;

/** Observe one first-page request. Cancellation and withdrawn consent discard it. */
export function observeCatalog() {
  if (!catalogConsent()) return null;
  const started = performance.now();
  let active = true;
  let finished = false;
  let parseStart: number | null = null;
  const metrics: CatalogMetrics = {};
  const check = () => { if (!catalogConsent()) active = false; };
  const storage = (event: StorageEvent) => {
    if (event.key === null || (event.key === CATALOG_CONSENT_KEY && event.newValue !== 'yes')) active = false;
  };
  window.addEventListener(CATALOG_CONSENT_EVENT, check);
  window.addEventListener('storage', storage);
  const dispose = () => {
    finished = true;
    window.removeEventListener(CATALOG_CONSENT_EVENT, check);
    window.removeEventListener('storage', storage);
  };
  const send = () => {
    if (finished) return;
    const shouldSend = active && catalogConsent();
    dispose();
    if (!shouldSend || !Object.keys(metrics).length) return;
    const width = window.innerWidth;
    try {
      void fetch('/api/general/performance', {
        method: 'POST', credentials: 'omit', cache: 'no-store', keepalive: true,
        referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: 'practice', device: width < 640 ? 'small' : width < 1024 ? 'medium' : 'large',
          consent: true, catalog_consent: true, metrics }),
      }).catch(() => undefined);
    } catch { /* Diagnostics must never interrupt the catalog. */ }
  };
  return {
    beforeParse(raw: unknown) {
      if (!active || typeof raw !== 'string') return;
      try {
        if (raw.length <= 10_000_000) {
          const bytes = new TextEncoder().encode(raw).byteLength;
          if (bytes <= 10_000_000) metrics.CATALOG_BYTES = bytes;
        }
        parseStart = performance.now();
      } catch { parseStart = null; }
    },
    afterParse() {
      if (parseStart === null) return;
      const elapsed = performance.now() - parseStart;
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 60_000) metrics.CATALOG_PARSE_MS = elapsed;
      parseStart = null;
    },
    complete(cache: CacheResult) {
      metrics['CATALOG_CACHE_' + cache] = 1;
      const elapsed = performance.now() - started;
      if (cache !== 'CLIENT' && cache !== 'SHARED' && Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 60_000)
        metrics.CATALOG_REQUEST_MS = elapsed;
      send();
    },
    failed() {
      for (const key of Object.keys(metrics)) delete metrics[key];
      metrics.CATALOG_FAILURE = 1;
      send();
    },
    dispose,
  };
}

export type CatalogObservation = NonNullable<ReturnType<typeof observeCatalog>>;
