import { readLocalGoals } from '@/features/practice/model/learningGoal';
import { readAdaptiveStorage } from '@/features/practice/model/useAdaptivePreference';
import { readTrainingState, trainingStorageKey } from '@/features/practice/model/trainingStore';
import {
  PRACTICE_TARGET_STORAGE_KEY, practiceTargetScope, readTargetStorage,
} from '@/features/practice/model/targets';
import type { TrainingSyncSnapshot } from '@/features/practice/model/useTrainingSync';

interface Entry { key: string; before: string | null; after: string }
interface Journal { version: 1; id: string; createdAt: number; entries: Entry[] }
const failedHere = new Map<string, string>();
const RECOVERY_EVENT = 'cf-tracker:practice-sync-recovery';
const RECOVERY_WAIT = 30_000;

export const syncApplyJournalKey = (trainingKey: string) => trainingKey + ':sync-apply-v1';

/** Storage may be unavailable while Practice is still usable in memory. */
export function hasSyncApplyJournal(trainingKey: string): boolean {
  try { return window.localStorage.getItem(syncApplyJournalKey(trainingKey)) !== null; }
  catch { return false; }
}

export function syncApplyStorageReady(trainingKey: string): boolean {
  try { return window.localStorage.getItem(syncApplyJournalKey(trainingKey)) === null; }
  catch { return false; }
}

export function onSyncApplyRecovery(listener: () => void) {
  window.addEventListener(RECOVERY_EVENT, listener);
  return () => window.removeEventListener(RECOVERY_EVENT, listener);
}

function put(key: string, value: string | null) {
  if (value === null) window.localStorage.removeItem(key);
  else window.localStorage.setItem(key, value);
}

function rollback(entries: Entry[], journalKey: string, journalText: string): boolean {
  try {
    // A different tab may have edited a key. Never overwrite an unrecognized value.
    if (entries.some(({ key, before, after }) => {
      const value = window.localStorage.getItem(key);
      return value !== before && value !== after;
    })) return false;
    for (const entry of [...entries].reverse()) {
      if (window.localStorage.getItem(journalKey) !== journalText) return false;
      const value = window.localStorage.getItem(entry.key);
      if (value === entry.before) continue;
      if (value !== entry.after) return false;
      put(entry.key, entry.before);
    }
    return true;
  } catch { return false; }
}

function parseJournal(raw: string, trainingKey: string): Journal | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1
      || !('id' in data) || typeof data.id !== 'string' || !data.id
      || !('createdAt' in data) || typeof data.createdAt !== 'number' || !Number.isSafeInteger(data.createdAt)
      || !('entries' in data) || !Array.isArray(data.entries) || data.entries.length > 4) return null;
    const allowed = new Set([trainingKey, trainingKey + ':goals-v1', trainingKey + ':adaptive-v1', PRACTICE_TARGET_STORAGE_KEY]);
    const seen = new Set<string>();
    for (const item of data.entries) {
      if (!item || typeof item !== 'object' || typeof item.key !== 'string' || !allowed.has(item.key)
        || seen.has(item.key) || !(item.before === null || typeof item.before === 'string')
        || typeof item.after !== 'string') return null;
      seen.add(item.key);
    }
    return data as Journal;
  } catch { return null; }
}

/** Recover only recognized keys, and never replace a value edited by another tab. */
export function recoverSyncApply(trainingKey: string): boolean {
  const key = syncApplyJournalKey(trainingKey);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return true;
    const journal = parseJournal(raw, trainingKey);
    if (!journal || (failedHere.get(key) !== journal.id && Date.now() - journal.createdAt < RECOVERY_WAIT)) return false;
    if (!rollback(journal.entries, key, raw) || window.localStorage.getItem(key) !== raw) return false;
    window.localStorage.removeItem(key);
    failedHere.delete(key);
    window.dispatchEvent(new Event('cf-tracker:practice-targets-changed'));
    return true;
  } catch { return false; }
}

/** Read the complete persisted state without changing any local preferences. */
export function readPracticeSyncLocal(account: string, handle: string): TrainingSyncSnapshot | null {
  const trainingKey = trainingStorageKey(account, handle);
  const training = readTrainingState(trainingKey);
  const goals = readLocalGoals(trainingKey + ':goals-v1');
  const adaptive = readAdaptiveStorage(trainingKey + ':adaptive-v1');
  const targets = readTargetStorage();
  if (training.error || goals.error || !adaptive || !targets) return null;
  const selected = targets.get(practiceTargetScope(account, handle)) ?? targets.get(handle) ?? null;
  return { version: 1, training: training.state, target: selected ?? (adaptive.enabled ? adaptive.manualTarget : null),
    adaptive: adaptive.enabled && selected === null, goal: goals.data.goal };
}

export function isPracticeSyncLocalCurrent(account: string, handle: string, expected: TrainingSyncSnapshot): boolean {
  const actual = readPracticeSyncLocal(account, handle);
  return actual !== null && JSON.stringify(actual) === JSON.stringify(expected);
}

/**
 * LocalStorage has no multi-key transaction. Journal the old values first,
 * write synchronously, then remove the journal to commit. A crash or failed
 * rollback leaves a recoverable copy and prevents sync until recovery.
 */
export function applyPracticeSync(
  account: string, handle: string, snapshot: TrainingSyncSnapshot, previous: TrainingSyncSnapshot,
): boolean {
  const trainingKey = trainingStorageKey(account, handle);
  const journalKey = syncApplyJournalKey(trainingKey);
  let journal: Journal | null = null;
  const touched: Entry[] = [];
  try {
    const storage = window.localStorage;
    if (storage.getItem(journalKey) !== null) return false;
    const keys = [trainingKey, trainingKey + ':goals-v1', trainingKey + ':adaptive-v1', PRACTICE_TARGET_STORAGE_KEY];
    const originals = new Map(keys.map(key => [key, storage.getItem(key)]));
    const goals = readLocalGoals(trainingKey + ':goals-v1');
    const targets = readTargetStorage();
    if (goals.error || !targets || !isPracticeSyncLocalCurrent(account, handle, previous)) return false;
    const scope = practiceTargetScope(account, handle);
    const nextTargets = new Map(targets);
    nextTargets.delete(handle);
    if (snapshot.adaptive || snapshot.target === null) nextTargets.delete(scope);
    else nextTargets.set(scope, snapshot.target);
    const values: [string, string][] = [
      [trainingKey, JSON.stringify(snapshot.training)],
      [trainingKey + ':goals-v1', JSON.stringify({ ...goals.data, goal: snapshot.goal ?? null })],
      [trainingKey + ':adaptive-v1', JSON.stringify({
        enabled: snapshot.adaptive, manualTarget: snapshot.adaptive ? snapshot.target : null,
      })],
      [PRACTICE_TARGET_STORAGE_KEY, JSON.stringify([...nextTargets])],
    ];
    const entries = values.filter(([key]) => key !== PRACTICE_TARGET_STORAGE_KEY
      || JSON.stringify([...nextTargets]) !== JSON.stringify([...targets]))
      .map(([key, after]) => ({ key, before: originals.get(key) ?? null, after }))
      .filter(entry => entry.before !== entry.after);
    if (!entries.length) return true;
    journal = { version: 1, id: globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random(), createdAt: Date.now(), entries };
    const journalText = JSON.stringify(journal);
    storage.setItem(journalKey, journalText);
    for (const entry of entries) {
      if (storage.getItem(journalKey) !== journalText || storage.getItem(entry.key) !== entry.before) throw new Error('Storage changed');
      touched.push(entry);
      storage.setItem(entry.key, entry.after);
    }
    if (storage.getItem(journalKey) !== journalText
      || entries.some(entry => storage.getItem(entry.key) !== entry.after)) throw new Error('Storage changed');
    storage.removeItem(journalKey);
    return true;
  } catch {
    if (journal) {
      let ownsJournal = false;
      try { ownsJournal = window.localStorage.getItem(journalKey) === JSON.stringify(journal); } catch { /* unavailable */ }
      if (ownsJournal && rollback(touched, journalKey, JSON.stringify(journal))) {
        try {
          if (window.localStorage.getItem(journalKey) === JSON.stringify(journal)) {
            window.localStorage.removeItem(journalKey);
            return false;
          }
        } catch { /* retain the journal */ }
      }
      // The journal may have been created even if a storage implementation threw.
      try {
        const raw = window.localStorage.getItem(journalKey);
        if (raw !== null) {
          if (raw === JSON.stringify(journal)) failedHere.set(journalKey, journal.id);
          window.dispatchEvent(new Event(RECOVERY_EVENT));
        }
      } catch { window.dispatchEvent(new Event(RECOVERY_EVENT)); }
    }
    return false;
  }
}
