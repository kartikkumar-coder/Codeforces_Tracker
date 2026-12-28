import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPracticeSync, hasSyncApplyJournal, recoverSyncApply, syncApplyJournalKey } from '@/features/practice/model/practiceSyncApply';
import { DIAGNOSTIC_QUESTIONS } from '@/features/practice/model/goalLearningPath';
import { emptyTrainingState, trainingStorageKey } from '@/features/practice/model/trainingStore';
import { PRACTICE_TARGET_STORAGE_KEY, practiceTargetScope } from '@/features/practice/model/targets';
import type { TrainingSyncSnapshot } from '@/features/practice/model/useTrainingSync';

const store = new Map<string, string>();
const account = 'account-a';
const handle = 'tourist';
const key = trainingStorageKey(account, handle);
const goals = key + ':goals-v1';
const adaptive = key + ':adaptive-v1';
const journal = syncApplyJournalKey(key);
const scope = practiceTargetScope(account, handle);
const other = practiceTargetScope('account-b', 'other');
const previous: TrainingSyncSnapshot = {
  version: 1, training: emptyTrainingState(), target: 1700, adaptive: false, goal: null,
};
const next: TrainingSyncSnapshot = {
  version: 1, training: { ...emptyTrainingState(), minutes: 90 }, target: 2100, adaptive: false,
  goal: { kind: 'topic', topicId: 'graphs', rating: null, weeklyMinutes: 120, updatedAt: 123 },
};
const diagnostic = { answers: [{ questionId: DIAGNOSTIC_QUESTIONS[0].id, optionIndex: 0 }], completedAt: 123 };

beforeEach(() => {
  store.clear();
  store.set(key, JSON.stringify(previous.training));
  store.set(goals, JSON.stringify({ goal: null, diagnostic }));
  store.set(adaptive, JSON.stringify({ enabled: false, manualTarget: null }));
  store.set(PRACTICE_TARGET_STORAGE_KEY, JSON.stringify([[scope, 1700], [other, 1300]]));
  vi.mocked(localStorage.getItem).mockImplementation(k => store.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { store.set(k, v); });
  vi.mocked(localStorage.removeItem).mockImplementation(k => { store.delete(k); });
});

afterEach(() => { vi.restoreAllMocks(); });

describe('Practice sync application', () => {
  it('commits all keys while preserving local diagnostics and other profiles', () => {
    expect(applyPracticeSync(account, handle, next, previous)).toBe(true);
    expect(JSON.parse(store.get(key)!)).toEqual(next.training);
    expect(JSON.parse(store.get(goals)!)).toEqual({ goal: next.goal, diagnostic });
    expect(JSON.parse(store.get(adaptive)!)).toEqual({ enabled: false, manualTarget: null });
    expect(JSON.parse(store.get(PRACTICE_TARGET_STORAGE_KEY)!)).toEqual([[scope, 2100], [other, 1300]]);
    expect(store.has(journal)).toBe(false);
  });

  it.each([key, goals, adaptive, PRACTICE_TARGET_STORAGE_KEY])('rolls back earlier writes when %s fails', failingKey => {
    const before = new Map(store);
    const incoming = { ...next, adaptive: true, target: 1900 };
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => {
      if (k === failingKey) throw new Error('quota');
      store.set(k, v);
    });
    expect(applyPracticeSync(account, handle, incoming, previous)).toBe(false);
    expect(store).toEqual(before);
  });

  it('recovers the journal after rollback itself fails without losing the previous copy', () => {
    const before = new Map(store);
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => {
      if (k === goals || (k === key && v === before.get(key))) throw new Error('quota');
      store.set(k, v);
    });
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    expect(hasSyncApplyJournal(key)).toBe(true);
    expect(store.get(key)).toBe(JSON.stringify(next.training));
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => { store.set(k, v); });
    expect(recoverSyncApply(key)).toBe(true);
    expect(store).toEqual(before);
  });

  it('never overwrites an intervening tab edit during recovery', () => {
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => {
      if (k === goals || (k === key && v === JSON.stringify(previous.training))) throw new Error('quota');
      store.set(k, v);
    });
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    const edit = JSON.stringify({ ...previous.training, minutes: 180 });
    store.set(key, edit);
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => { store.set(k, v); });
    expect(recoverSyncApply(key)).toBe(false);
    expect(store.get(key)).toBe(edit);
    expect(store.has(journal)).toBe(true);
  });

  it('keeps the recovery journal if another tab edits an already-written key before commit', () => {
    const otherEdit = JSON.stringify({ ...previous.training, minutes: 30 });
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => {
      store.set(k, v);
      if (k === PRACTICE_TARGET_STORAGE_KEY) store.set(key, otherEdit);
    });
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    expect(store.get(key)).toBe(otherEdit);
    expect(store.has(journal)).toBe(true);
    expect(recoverSyncApply(key)).toBe(false);
    expect(store.get(key)).toBe(otherEdit);
  });

  it('rejects a stale local target before writing any snapshot keys', () => {
    store.set(PRACTICE_TARGET_STORAGE_KEY, JSON.stringify([[scope, 2300], [other, 1300]]));
    const before = new Map(store);
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    expect(store).toEqual(before);
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('rejects a stale training copy and unreadable target storage', () => {
    store.set(key, JSON.stringify({ ...previous.training, minutes: 180 }));
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    store.set(key, JSON.stringify(previous.training));
    store.set(PRACTICE_TARGET_STORAGE_KEY, '{broken');
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    expect(store.has(journal)).toBe(false);
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('refuses a fresh journal from another tab and an unrecognized journal', () => {
    store.set(journal, JSON.stringify({ version: 1, id: 'other-tab', createdAt: Date.now(),
      entries: [{ key, before: null, after: JSON.stringify(next.training) }] }));
    expect(recoverSyncApply(key)).toBe(false);
    expect(applyPracticeSync(account, handle, next, previous)).toBe(false);
    store.set(journal, JSON.stringify({ version: 1, id: 'bad', createdAt: 0,
      entries: [{ key: 'unrelated', before: null, after: 'x' }] }));
    expect(recoverSyncApply(key)).toBe(false);
    expect(store.has(journal)).toBe(true);
  });
});
