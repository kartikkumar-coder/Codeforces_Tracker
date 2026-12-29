/** Browser-local consent for optional catalog diagnostics. */
export const CATALOG_CONSENT_KEY = 'cf-tracker-catalog-diagnostics-consent-v1';
export const CATALOG_CONSENT_EVENT = 'cf-tracker:catalog-diagnostics-consent';

export function catalogConsent(): boolean {
  try { return window.localStorage.getItem(CATALOG_CONSENT_KEY) === 'yes'; } catch { return false; }
}

export function setCatalogConsent(enabled: boolean): boolean {
  try {
    if (enabled) window.localStorage.setItem(CATALOG_CONSENT_KEY, 'yes');
    else window.localStorage.removeItem(CATALOG_CONSENT_KEY);
    window.dispatchEvent(new Event(CATALOG_CONSENT_EVENT));
    return true;
  } catch { return false; }
}
