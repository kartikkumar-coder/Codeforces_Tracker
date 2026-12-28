import { useCallback, useEffect, useState } from 'react';
import { emptyOpportunityStore, parseOpportunityStore, type OpportunityStore } from '@/features/practice/model/opportunityPlanner';

const CHANGE = 'cf-tracker:opportunities-changed';

export function readOpportunityStore(key: string): { store: OpportunityStore; error: string | null } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { store: emptyOpportunityStore(), error: null };
    const store = parseOpportunityStore(JSON.parse(raw) as unknown);
    if (store) return { store, error: null };
  } catch { /* Keep the original data intact when storage is unavailable. */ }
  return { store: emptyOpportunityStore(), error: 'Opportunity plans could not be read. Saved data was left untouched.' };
}

export function useOpportunityPlanner(key: string) {
  const [snapshot, setSnapshot] = useState(() => readOpportunityStore(key));
  const reload = useCallback(() => setSnapshot(readOpportunityStore(key)), [key]);
  const update = useCallback((change: (store: OpportunityStore) => OpportunityStore | null): boolean => {
    const latest = readOpportunityStore(key);
    if (latest.error) { setSnapshot(latest); return false; }
    const next = change(latest.store);
    if (!next || !parseOpportunityStore(next)) {
      setSnapshot({ ...latest, error: 'The plan changed or could not be validated. Review the latest copy and try again.' });
      return false;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      setSnapshot({ store: next, error: null });
      window.dispatchEvent(new CustomEvent(CHANGE, { detail: key }));
      return true;
    } catch {
      setSnapshot({ ...latest, error: 'The change could not be saved. Check browser storage and retry.' });
      return false;
    }
  }, [key]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) reload(); };
    const onChange = (event: Event) => { if ((event as CustomEvent<string>).detail === key) reload(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE, onChange);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener(CHANGE, onChange); };
  }, [key, reload]);
  return { ...snapshot, update, reload };
}
