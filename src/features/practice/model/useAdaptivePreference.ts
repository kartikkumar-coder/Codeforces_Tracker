import { useCallback, useEffect, useState } from 'react';

export interface AdaptivePreference {
  enabled: boolean;
  manualTarget: number | null;
}

const DEFAULT: AdaptivePreference = { enabled: false, manualTarget: null };

export function readAdaptiveStorage(key: string): AdaptivePreference | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return DEFAULT;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('enabled' in value) || typeof value.enabled !== 'boolean'
      || !('manualTarget' in value)) return null;
    const target = value.manualTarget;
    if (target !== null && !(typeof target === 'number' && Number.isSafeInteger(target) && target >= 800 && target <= 10000)) return null;
    return { enabled: value.enabled, manualTarget: target };
  } catch {
    return null;
  }
}

/** The caller remounts this hook when the account or profile changes. */
export function useAdaptivePreference(key: string) {
  const [preference, setPreference] = useState(() => readAdaptiveStorage(key) ?? DEFAULT);
  const [error, setError] = useState<string | null>(() => readAdaptiveStorage(key) === null
    ? 'Difficulty settings could not be read. Existing storage was left untouched.' : null);
  const reload = useCallback(() => {
    const saved = readAdaptiveStorage(key);
    if (!saved) { setError('Difficulty settings could not be read. Existing storage was left untouched.'); return; }
    setPreference(saved);
    setError(null);
  }, [key]);
  const update = useCallback((next: AdaptivePreference) => {
    if (readAdaptiveStorage(key) === null) {
      setError('Difficulty settings could not be read. Existing storage was left untouched.');
      return false;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      setPreference(next);
      setError(null);
      return true;
    } catch {
      setError('Difficulty settings could not be saved in this browser.');
      return false;
    }
  }, [key]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, reload]);
  return { preference, update, error, reload };
}
