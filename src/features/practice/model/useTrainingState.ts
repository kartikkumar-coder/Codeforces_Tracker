import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyTrainingState, readTrainingState, type TrainingState } from '@/features/practice/model/trainingStore';

type Change = (state: TrainingState) => TrainingState;
interface Snapshot {
  state: TrainingState;
  error: string | null;
  dirty: boolean;
  baseline: string | null;
}

function load(key: string): Snapshot {
  const result = readTrainingState(key);
  return { ...result, dirty: false, baseline: result.error ? null : JSON.stringify(result.state) };
}

/** The caller remounts this hook when the profile key changes. */
export function useTrainingState(key: string) {
  const [snapshot, setSnapshot] = useState(() => load(key));
  const current = useRef(snapshot);
  const publish = useCallback((next: Snapshot) => {
    current.current = next;
    setSnapshot(next);
  }, []);

  const update = useCallback((change: Change, requireClean = false) => {
    const previous = current.current;
    const latest = previous.dirty ? previous : load(key);
    if (requireClean && (previous.dirty || previous.error || latest.error)) {
      if (latest.error && !previous.dirty) publish({ ...previous, error: latest.error });
      return false;
    }
    const base = latest.error ? previous.state : latest.state;
    const state = change(base);
    if (state === base) {
      if (!previous.dirty && !latest.error && (latest.baseline !== previous.baseline || previous.error)) publish(latest);
      else if (!previous.dirty && latest.error !== previous.error) publish({ ...previous, error: latest.error });
      return !previous.dirty && !latest.error;
    }
    if (previous.dirty || latest.error) {
      publish({ ...previous, state, dirty: true, error: latest.error ?? previous.error });
      return false;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(state));
      publish({ state, error: null, dirty: false, baseline: JSON.stringify(state) });
      return true;
    } catch {
      if (requireClean) {
        publish({ ...latest, error: 'The local merge could not be saved. No training changes were applied.' });
        return false;
      }
      publish({ ...latest, state, dirty: true, error: 'Changes could not be saved to this browser. They remain in this session.' });
      return false;
    }
  }, [key, publish]);

  const retry = useCallback(() => {
    const previous = current.current;
    const latest = load(key);
    if (latest.error) { publish({ ...previous, error: latest.error }); return; }
    if (!previous.dirty) { publish(latest); return; }
    if (previous.baseline !== latest.baseline && !(previous.baseline === null && latest.baseline === JSON.stringify(emptyTrainingState()))) {
      publish({ ...previous, error: 'Saved data changed in another tab. Load the saved copy to discard this session’s unsaved changes.' });
      return;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(previous.state));
      publish({ ...previous, dirty: false, error: null, baseline: JSON.stringify(previous.state) });
    } catch {
      publish({ ...previous, error: 'Changes could not be saved to this browser. They remain in this session.' });
    }
  }, [key, publish]);

  const reload = useCallback(() => {
    const latest = load(key);
    if (latest.error) publish({ ...current.current, error: latest.error });
    else publish(latest);
  }, [key, publish]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      if (current.current.dirty) {
        publish({ ...current.current, error: 'Saved data changed in another tab. Load the saved copy to discard this session’s unsaved changes.' });
      } else publish(load(key));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, publish]);

  return { state: snapshot.state, error: snapshot.error, dirty: snapshot.dirty, update, retry, reload };
}
