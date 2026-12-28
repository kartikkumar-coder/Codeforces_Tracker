import { useEffect, useState } from 'react';
import { PERFORMANCE_CONSENT_EVENT, PERFORMANCE_CONSENT_KEY, performanceConsent, setPerformanceConsent } from './diagnostics';

export function PerformanceDiagnosticsSettings() {
  const [enabled, setEnabled] = useState(performanceConsent);
  const [error, setError] = useState(false);
  useEffect(() => {
    const refresh = () => setEnabled(performanceConsent());
    const storage = (event: StorageEvent) => {
      if (event.key === PERFORMANCE_CONSENT_KEY || event.key === null) refresh();
    };
    window.addEventListener(PERFORMANCE_CONSENT_EVENT, refresh);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(PERFORMANCE_CONSENT_EVENT, refresh);
      window.removeEventListener('storage', storage);
    };
  }, []);
  return <section aria-labelledby="performance-diagnostics-title" className="space-y-2">
    <h3 id="performance-diagnostics-title" className="font-semibold">Optional performance diagnostics</h3>
    <p className="text-sm">Share anonymous page speed and responsiveness measurements from this browser.
      Only a broad page and screen-size category and metric values are sent. No handles, URLs or account identifiers are included.
      Turning this off stops future sends. Existing anonymous totals cannot be linked back to you.</p>
    <label className="inline-flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={enabled} onChange={event => {
        const next = event.target.checked;
        if (setPerformanceConsent(next)) { setEnabled(next); setError(false); }
        else setError(true);
      }} />
      Share anonymous performance measurements
    </label>
    {error && <p role="alert">Browser storage is unavailable. The preference could not be saved.</p>}
  </section>;
}
