import { useCallback, useEffect, useRef, useState } from 'react';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import {
  readLearningPreferences, readLearningPreferencesForUpdate, writeLearningPreferences, type LearningPreferences,
} from '@/features/practice/model/learning';

type Change = (current: LearningPreferences) => LearningPreferences;
// Keep unsaved edits across in-app navigation until the learner retries.
const pending = new Map<string, Change[]>();
function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ''; }
function updateUnloadWarning() {
  if (pending.size) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
}
function apply(base: LearningPreferences, changes: readonly Change[]): LearningPreferences {
  return changes.reduce((current, change) => change(current), base);
}

/** Rebase explicit edits on the latest local copy and retain failed writes for retry. */
export function useLearningPreferences(key: string, initialTopic: string | null) {
  const [preferences, publishState] = useState(() => {
    const current = apply(readLearningPreferences(key), pending.get(key) ?? []);
    // Use the linked topic on the first render. The effect below persists it
    // against the latest saved copy without requesting the old topic first.
    return initialTopic && PRACTICE_TOPICS.some(topic => topic.id === initialTopic)
      ? { ...current, selectedTopic: initialTopic } : current;
  });
  const visible = useRef(preferences);
  const [error, setError] = useState<string | null>(() => pending.has(key)
    ? 'Learning changes are waiting to be saved. Retry browser storage.'
    : readLearningPreferencesForUpdate(key) === null ? 'Saved learning progress could not be read. Existing storage was left untouched.' : null);
  const publish = useCallback((next: LearningPreferences) => { visible.current = next; publishState(next); }, []);
  const flush = useCallback(() => {
    const latest = readLearningPreferencesForUpdate(key);
    const changes = pending.get(key) ?? [];
    if (!latest) {
      publish(apply(visible.current, changes));
      setError('Saved learning progress could not be read. Existing storage was left untouched. Retry browser storage.');
      return false;
    }
    const next = apply(latest, changes);
    if (changes.length && !writeLearningPreferences(key, next)) {
      publish(next);
      setError('Learning progress could not be saved. Changes remain in this tab. Retry browser storage.');
      return false;
    }
    pending.delete(key);
    updateUnloadWarning();
    publish(next);
    setError(null);
    return true;
  }, [key, publish]);
  const update = useCallback((change: Change) => {
    pending.set(key, [...(pending.get(key) ?? []), change]);
    updateUnloadWarning();
    return flush();
  }, [key, flush]);
  useEffect(() => {
    if (initialTopic && PRACTICE_TOPICS.some(topic => topic.id === initialTopic)) {
      const latest = readLearningPreferencesForUpdate(key);
      if (latest?.selectedTopic !== initialTopic) update(current => ({ ...current, selectedTopic: initialTopic }));
    }
  }, [key, initialTopic, update]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      const latest = readLearningPreferencesForUpdate(key);
      if (!latest) { setError('Saved learning progress could not be read. Existing storage was left untouched.'); return; }
      publish(apply(latest, pending.get(key) ?? []));
      if (!pending.has(key)) setError(null);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, publish]);
  return { preferences, setPreferences: update, error, retry: flush };
}
