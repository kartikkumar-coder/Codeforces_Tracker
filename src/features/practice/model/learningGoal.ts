import { useCallback, useEffect, useRef, useState } from 'react';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { parseDiagnosticResult, type DiagnosticResult, type LearningGoal } from '@/features/practice/model/goalLearningPath';

export const WEEKLY_MINUTES = [60, 120, 180, 300] as const;
export type WeeklyMinutes = typeof WEEKLY_MINUTES[number];

export type GoalSettings = {
  kind: 'rating' | 'topic';
  rating: number | null;
  topicId: string | null;
  weeklyMinutes: WeeklyMinutes;
  updatedAt: number;
};

export function parseGoalSettings(value: unknown): GoalSettings | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if ((data.kind !== 'rating' && data.kind !== 'topic')
    || !WEEKLY_MINUTES.some(minutes => minutes === data.weeklyMinutes)
    || typeof data.updatedAt !== 'number' || !Number.isSafeInteger(data.updatedAt) || data.updatedAt < 0
    || data.updatedAt > 8_640_000_000_000_000) return null;
  if (data.kind === 'rating' && !(typeof data.rating === 'number' && Number.isInteger(data.rating)
    && data.rating >= 800 && data.rating <= 3500 && data.rating % 100 === 0 && data.topicId === null)) return null;
  if (data.kind === 'topic' && !(data.rating === null && typeof data.topicId === 'string'
    && PRACTICE_TOPICS.some(topic => topic.id === data.topicId))) return null;
  return { kind: data.kind, rating: data.rating as number | null, topicId: data.topicId as string | null,
    weeklyMinutes: data.weeklyMinutes as WeeklyMinutes, updatedAt: data.updatedAt };
}

export function pathGoal(settings: GoalSettings): LearningGoal {
  return settings.kind === 'rating' ? { kind: 'rating', rating: settings.rating! }
    : { kind: 'topic', topicId: settings.topicId! };
}

export interface LocalGoals { goal: GoalSettings | null; diagnostic: DiagnosticResult | null }

export function readLocalGoals(key: string): { data: LocalGoals; error: string | null } {
  const empty = { goal: null, diagnostic: null };
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { data: empty, error: null };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('goal' in value) || !('diagnostic' in value)) throw new Error();
    const goal = value.goal === null ? null : parseGoalSettings(value.goal);
    const diagnostic = value.diagnostic === null ? null : parseDiagnosticResult(value.diagnostic);
    if ((value.goal !== null && !goal) || (value.diagnostic !== null && !diagnostic)) throw new Error();
    return { data: { goal, diagnostic }, error: null };
  } catch {
    return { data: empty, error: 'Learning goals could not be read from browser storage. Saved data was left untouched.' };
  }
}

/** The caller remounts when the account or profile changes. Diagnostic answers stay local. */
export function useLearningGoal(key: string) {
  const [snapshot, setSnapshot] = useState(() => readLocalGoals(key));
  const current = useRef(snapshot);
  const publish = useCallback((next: ReturnType<typeof readLocalGoals>) => {
    current.current = next;
    setSnapshot(next);
  }, []);
  const update = useCallback((change: (data: LocalGoals) => LocalGoals) => {
    const latest = readLocalGoals(key);
    if (latest.error) { publish(latest); return false; }
    const data = change(latest.data);
    try {
      window.localStorage.setItem(key, JSON.stringify(data));
      publish({ data, error: null });
      return true;
    } catch {
      publish({ ...current.current, error: 'Learning goals could not be saved to this browser.' });
      return false;
    }
  }, [key, publish]);
  const setGoal = useCallback((goal: GoalSettings | null) => update(data => ({ ...data, goal })), [update]);
  const setDiagnostic = useCallback((diagnostic: DiagnosticResult | null) => update(data => ({ ...data, diagnostic })), [update]);
  const reload = useCallback(() => publish(readLocalGoals(key)), [key, publish]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) reload(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, reload]);
  return { ...snapshot.data, error: snapshot.error, setGoal, setDiagnostic, reload };
}
