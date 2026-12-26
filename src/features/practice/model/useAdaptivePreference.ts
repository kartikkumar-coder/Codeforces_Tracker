import { useCallback, useEffect, useState } from 'react';

export interface AdaptivePreference {
  enabled: boolean;
  manualTarget: number | null;
}

const DEFAULT: AdaptivePreference = { enabled: false, manualTarget: null };

function read(key: string): AdaptivePreference {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return DEFAULT;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('enabled' in value) || !('manualTarget' in value)) return DEFAULT;
    const target = value.manualTarget;
    return { enabled: value.enabled === true, manualTarget: typeof target === 'number'
      && Number.isSafeInteger(target) && target >= 800 && target <= 10000 ? target : null };
  } catch {
    return DEFAULT;
  }
}

/** The caller remounts this hook when the account or profile changes. */
export function useAdaptivePreference(key: string) {
  const [preference, setPreference] = useState(() => read(key));
  const [error, setError] = useState<string | null>(null);
  const update = useCallback((next: AdaptivePreference) => {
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
      if (event.key === key || event.key === null) setPreference(read(key));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);
  return { preference, update, error };
}
