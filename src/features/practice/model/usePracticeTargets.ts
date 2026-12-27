import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PRACTICE_TARGET_STORAGE_KEY, claimLegacyTarget, practiceTargetScope, readPracticeTargets, readTargetStorage, saveTargetStorage,
} from '@/features/practice/model/targets';

type Changes = Map<string, number | null>;
const TARGETS_CHANGED = 'cf-tracker:practice-targets-changed';

/** Notify the owning hook after a successful same-tab sync transaction. */
export function notifyPracticeTargetsChanged() {
  window.dispatchEvent(new Event(TARGETS_CHANGED));
}

function applyChanges(base: ReadonlyMap<string, number>, changes: Changes): ReadonlyMap<string, number> {
  const next = new Map(base);
  for (const [key, value] of changes) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  return next;
}

/** Rebase each explicit change on the latest stored map, preserving other profiles and tabs. */
export function usePracticeTargets() {
  const [targets, setTargets] = useState<ReadonlyMap<string, number>>(readPracticeTargets);
  const visible = useRef(targets);
  const pending = useRef<Changes>(new Map());
  const [error, setError] = useState<string | null>(() => readTargetStorage() === null
    ? 'Saved difficulty preferences could not be read. Existing storage was left untouched.' : null);
  const publish = useCallback((next: ReadonlyMap<string, number>) => {
    visible.current = next;
    setTargets(next);
  }, []);
  const flush = useCallback(() => {
    const latest = readTargetStorage();
    if (latest === null) {
      publish(applyChanges(visible.current, pending.current));
      setError('Difficulty preferences could not be read. Existing storage was left untouched. Retry to save this tab’s changes.');
      return;
    }
    const next = applyChanges(latest, pending.current);
    if (pending.current.size && !saveTargetStorage(next)) {
      publish(next);
      setError('Difficulty preferences could not be saved. Your selection remains in this tab. Retry when storage is available.');
      return;
    }
    pending.current.clear();
    publish(next);
    setError(null);
  }, [publish]);
  const setTarget = useCallback((account: string | null, handle: string, target: number | null) => {
    if (target !== null && (!Number.isSafeInteger(target) || target < 800 || target > 10000)) return;
    if (handle) pending.current.set(handle, null);
    pending.current.set(practiceTargetScope(account, handle), target);
    flush();
  }, [flush]);
  const claim = useCallback((account: string, handle: string) => {
    const latest = readTargetStorage();
    if (!latest) return;
    const next = claimLegacyTarget(applyChanges(latest, pending.current), account, handle);
    if (next.size === latest.size && !latest.has(handle)) return;
    const legacy = applyChanges(latest, pending.current);
    if (!legacy.has(handle)) return;
    const scoped = practiceTargetScope(account, handle);
    if (!legacy.has(scoped)) pending.current.set(scoped, next.get(scoped)!);
    pending.current.set(handle, null);
    flush();
  }, [flush]);
  useEffect(() => {
    const reload = () => {
      const latest = readTargetStorage();
      if (latest === null) {
        setError('Saved difficulty preferences could not be read. Existing storage was left untouched.');
        return;
      }
      publish(applyChanges(latest, pending.current));
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === PRACTICE_TARGET_STORAGE_KEY) reload();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(TARGETS_CHANGED, reload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(TARGETS_CHANGED, reload);
    };
  }, [publish]);
  return { targets, error, setTarget, claim, retry: flush };
}
