import { useEffect, useState } from 'react';
import { CATALOG_CONSENT_EVENT, CATALOG_CONSENT_KEY, catalogConsent, setCatalogConsent } from './catalogConsent';
import { PERFORMANCE_CONSENT_EVENT, PERFORMANCE_CONSENT_KEY, performanceConsent, setPerformanceConsent } from './diagnostics';
import { PRACTICE_TASK_CONSENT_EVENT, PRACTICE_TASK_CONSENT_KEY, practiceTaskConsent, setPracticeTaskConsent } from './practiceTask';

export function PerformanceDiagnosticsSettings() {
  const [enabled, setEnabled] = useState(performanceConsent);
  const [taskEnabled, setTaskEnabled] = useState(practiceTaskConsent);
  const [catalogEnabled, setCatalogEnabled] = useState(catalogConsent);
  const [error, setError] = useState(false);
  useEffect(() => {
    const refresh = () => {
      setEnabled(performanceConsent()); setTaskEnabled(practiceTaskConsent()); setCatalogEnabled(catalogConsent());
    };
    const storage = (event: StorageEvent) => {
      if (event.key === PERFORMANCE_CONSENT_KEY || event.key === PRACTICE_TASK_CONSENT_KEY || event.key === CATALOG_CONSENT_KEY || event.key === null) refresh();
    };
    window.addEventListener(PERFORMANCE_CONSENT_EVENT, refresh);
    window.addEventListener(PRACTICE_TASK_CONSENT_EVENT, refresh);
    window.addEventListener(CATALOG_CONSENT_EVENT, refresh);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(PERFORMANCE_CONSENT_EVENT, refresh);
      window.removeEventListener(PRACTICE_TASK_CONSENT_EVENT, refresh);
      window.removeEventListener(CATALOG_CONSENT_EVENT, refresh);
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
    <p className="text-sm">Separately, you can share the time from starting the Practice workspace until a new full plan is ready,
      or whether no plan was available. This sends only a duration, outcome and screen-size category.
      Saved plans are excluded. This choice is off by default.</p>
    <label className="inline-flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={taskEnabled} onChange={event => {
        const next = event.target.checked;
        if (setPracticeTaskConsent(next)) { setTaskEnabled(next); setError(false); }
        else setError(true);
      }} />
      Share anonymous Practice readiness measurements
    </label>
    <p className="text-sm">Separately, share first-page catalog response size, parse and request time,
      cache status and failures. These measurements exclude topic, search, profile and account details.
      This choice is off by default.</p>
    <label className="inline-flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={catalogEnabled} onChange={event => {
        const next = event.target.checked;
        if (setCatalogConsent(next)) { setCatalogEnabled(next); setError(false); }
        else setError(true);
      }} />
      Share anonymous Practice catalog diagnostics
    </label>
    {error && <p role="alert">Browser storage is unavailable. The preference could not be saved.</p>}
  </section>;
}
