import { useCallback, useEffect, useState } from 'react';
import { emptyContestStore, parseContestStore, type ContestStore } from '@/features/practice/model/contestTraining';

const CHANGE_EVENT = 'cf-tracker:contest-store-changed';

function read(key: string): { store: ContestStore; error: string | null } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { store: emptyContestStore(), error: null };
    const store = parseContestStore(JSON.parse(raw) as unknown);
    if (store) return { store, error: null };
  } catch { /* Preserve unreadable or unavailable storage. */ }
  return { store: emptyContestStore(), error: 'Contest sessions could not be read. Saved data was left untouched.' };
}

/** Sessions stay in this browser and are scoped to the current account and profile. */
export function useContestStore(key: string) {
  const [snapshot, setSnapshot] = useState(() => read(key));
  const reload = useCallback(() => setSnapshot(read(key)), [key]);
  const update = useCallback((change: (store: ContestStore) => ContestStore): boolean => {
    const latest = read(key);
    if (latest.error) { setSnapshot(latest); return false; }
    const next = change(latest.store);
    if (next === latest.store) {
      setSnapshot(previous => JSON.stringify(previous) === JSON.stringify(latest) ? previous : latest);
      return true;
    }
    if (!parseContestStore(next)) {
      setSnapshot({ ...latest, error: 'The contest change could not be validated. Saved data was left untouched.' });
      return false;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      setSnapshot({ store: next, error: null });
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: key }));
      return true;
    } catch {
      setSnapshot({ ...latest, error: 'The contest change could not be saved. Check browser storage and retry.' });
      return false;
    }
  }, [key]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) reload(); };
    const onChange = (event: Event) => { if ((event as CustomEvent<string>).detail === key) reload(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener(CHANGE_EVENT, onChange); };
  }, [key, reload]);
  return { ...snapshot, update, reload };
}
