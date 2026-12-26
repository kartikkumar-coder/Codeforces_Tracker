import { useCallback, useEffect, useState } from 'react';
import { INSIGHT_DAYS, type InsightDays } from '@/features/practice/model/progressInsights';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

interface Preferences { days: InsightDays; dismissed: string[]; accepted: string[] }
const empty = (): Preferences => ({ days: 30, dismissed: [], accepted: [] });
const topics = new Set(PRACTICE_TOPICS.map(t => t.id));
function validId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const parts = value.split(':');
  const [kind, topic, hash] = parts;
  return parts.length === 3 && (kind === 'focus' || kind === 'target') && topics.has(topic) && /^[a-f0-9]{8}$/.test(hash ?? '');
}
function read(key: string): { value: Preferences; error: string | null } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { value: empty(), error: null };
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === 'object' && 'days' in data && INSIGHT_DAYS.some(d => d === data.days)
      && 'dismissed' in data && Array.isArray(data.dismissed) && data.dismissed.length <= 100 && data.dismissed.every(validId)
      && 'accepted' in data && Array.isArray(data.accepted) && data.accepted.length <= 100 && data.accepted.every(validId)) {
      return { value: { days: data.days as InsightDays, dismissed: [...new Set(data.dismissed as string[])],
        accepted: [...new Set(data.accepted as string[])] }, error: null };
    }
  } catch { /* Preserve unreadable storage. */ }
  return { value: empty(), error: 'Insight preferences could not be read. Saved data was left untouched.' };
}

/** Dismissals and the selected date range stay local to this account and profile. */
export function useInsightPreferences(key: string) {
  const [snapshot, setSnapshot] = useState(() => read(key));
  const reload = useCallback(() => setSnapshot(read(key)), [key]);
  const update = useCallback((change: (value: Preferences) => Preferences) => {
    const latest = read(key);
    if (latest.error) { setSnapshot(latest); return false; }
    const value = change(latest.value);
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      setSnapshot({ value, error: null });
      return true;
    } catch {
      setSnapshot({ ...latest, error: 'Insight preferences could not be saved. Check browser storage and retry.' });
      return false;
    }
  }, [key]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) reload(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, reload]);
  const mark = (id: string, kind: 'accepted' | 'dismissed') => validId(id) && update(p => ({ ...p,
    [kind]: [...new Set([...p[kind], id])].slice(-100) }));
  return { ...snapshot.value, error: snapshot.error, reload,
    setDays: (days: InsightDays) => update(p => ({ ...p, days })), mark,
    unmark: (id: string) => update(p => ({ ...p, accepted: p.accepted.filter(item => item !== id) })),
    restoreDismissed: () => update(p => ({ ...p, dismissed: [] })) };
}
