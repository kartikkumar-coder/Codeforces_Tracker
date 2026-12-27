import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import {
  CHECKPOINT_FIRST_REVIEW_MS as DAY, CHECKPOINT_REPEAT_REVIEW_MS as WEEK, checkpointNextDue, checkpointStorageKey,
  getCheckpointQuestions, legacyCheckpointStorageKey, parseCheckpointProgress, readCheckpoint,
  recordCheckpoint, saveCheckpoint, selectCheckpointSession,
} from '@/features/practice/model/topicCheckpoint';

const now = 1_700_000_000_000;
const key = checkpointStorageKey('profile:a', 'graphs');
const oldKey = legacyCheckpointStorageKey('profile:a', 'graphs');
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => store.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { store.set(k, v); });
});

describe('spaced retrieval evidence', () => {
  it('provides two disjoint, deterministic, valid forms for each topic', () => {
    for (const topic of PRACTICE_TOPICS) {
      const a = getCheckpointQuestions(topic.id, 'A');
      const b = getCheckpointQuestions(topic.id, 'B');
      expect(a).toHaveLength(3);
      expect(b).toHaveLength(3);
      expect(new Set([...a, ...b].map(q => q.prompt)).size, topic.id).toBe(6);
      expect(getCheckpointQuestions(topic.id, 'B')).toEqual(b);
      for (const q of [...a, ...b]) {
        expect(new Set(q.options).size).toBe(3);
        expect(q.options[q.correctIndex]).toBeTruthy();
        expect(q.explanation.length).toBeGreaterThan(15);
      }
    }
    expect(getCheckpointQuestions('unknown', 'B')).toEqual([]);
  });

  it('alternates only after the due boundary and never credits a session started early', () => {
    const first = recordCheckpoint(null, 3, now)!;
    expect(first.anchorVariant).toBe('A');
    const early = selectCheckpointSession(first, now + DAY - 1);
    expect(early).toMatchObject({ variant: 'A', kind: 'retry' });
    const lateFinish = recordCheckpoint(first, 3, now + DAY + 1, early)!;
    expect(lateFinish.lastRecallAt).toBeNull();
    expect(checkpointNextDue(lateFinish)).toBe(now + DAY);
    const due = selectCheckpointSession(lateFinish, now + DAY + 2);
    expect(due).toMatchObject({ variant: 'B', kind: 'spaced' });
    const second = recordCheckpoint(lateFinish, 3, now + DAY + 3, due)!;
    expect(second).toMatchObject({ anchorVariant: 'B', lastRecallAt: now + DAY + 3 });
    expect(checkpointNextDue(second)).toBe(now + DAY + 3 + WEEK);
    expect(selectCheckpointSession(second, now + DAY + 3 + WEEK)).toMatchObject({ variant: 'A', kind: 'spaced' });
  });

  it('does not credit the same form even if a caller submits it after the due date', () => {
    const first = recordCheckpoint(null, 3, now)!;
    const repeated = recordCheckpoint(first, 3, now + DAY, { variant: 'A', startedAt: now + DAY, baseRevision: first.revision, kind: 'spaced' })!;
    expect(repeated.lastRecallAt).toBeNull();
    expect(repeated.anchorVariant).toBe('A');
    expect(selectCheckpointSession(repeated, now + DAY + 1).variant).toBe('B');
  });

  it('keeps a failed form for corrective retries and restarts the spacing interval', () => {
    const first = recordCheckpoint(null, 3, now)!;
    const due = selectCheckpointSession(first, now + DAY);
    const failed = recordCheckpoint(first, 2, now + DAY + 1, due)!;
    expect(failed).toMatchObject({ anchorVariant: null, lastVariant: 'B', firstPassAt: null, lastRecallAt: null });
    const retry = selectCheckpointSession(failed, now + DAY + 2);
    expect(retry).toMatchObject({ variant: 'B', kind: 'retry' });
    const passed = recordCheckpoint(failed, 3, now + DAY + 3, retry)!;
    expect(passed.anchorVariant).toBe('B');
    expect(checkpointNextDue(passed)).toBe(now + 2 * DAY + 3);
  });

  it('reads v1 without writing, preserves the old schedule, and migrates on the next completion', () => {
    const legacy = { version: 1, lastAttemptAt: now, lastCorrect: 3, firstPassAt: now - 2 * DAY, lastRecallAt: now };
    store.set(oldKey, JSON.stringify(legacy));
    const loaded = readCheckpoint(key);
    expect(loaded.progress).toMatchObject({ version: 2, anchorVariant: 'A', lastVariant: 'A', legacy: true, lastRecallAt: now });
    expect(checkpointNextDue(loaded.progress)).toBe(now + WEEK);
    expect(store.has(key)).toBe(false);
    const session = selectCheckpointSession(loaded.progress, now + WEEK);
    expect(session.variant).toBe('B');
    const saved = saveCheckpoint(key, loaded.progress, 3, now + WEEK + 1, session);
    expect(saved.error).toBeNull();
    expect(JSON.parse(store.get(key)!)).toMatchObject({ version: 2, anchorVariant: 'B', legacy: true });
    expect(JSON.parse(store.get(oldKey)!)).toEqual(legacy);
    expect(readCheckpoint(key).progress).toEqual(saved.progress);
  });

  it('preserves unreadable legacy data and does not fall back past an unreadable v2 copy', () => {
    store.set(oldKey, '{bad');
    expect(readCheckpoint(key).error).toMatch(/left untouched/);
    expect(saveCheckpoint(key, null, 3, now).error).toBeTruthy();
    expect(store.has(key)).toBe(false);
    store.set(oldKey, JSON.stringify({ version: 1, lastAttemptAt: now, lastCorrect: 1, firstPassAt: null, lastRecallAt: null }));
    store.set(key, '{bad');
    expect(readCheckpoint(key).error).toMatch(/left untouched/);
    expect(saveCheckpoint(key, null, 3, now + 1).error).toBeTruthy();
    expect(store.get(key)).toBe('{bad');
  });

  it('rejects stale in-flight sessions after another tab completes a check', () => {
    const first = saveCheckpoint(key, null, 3, now).progress!;
    const stale = selectCheckpointSession(first, now + DAY);
    const newer = saveCheckpoint(key, first, 3, now + DAY + 1, stale).progress!;
    const result = saveCheckpoint(key, first, 1, now + DAY + 2, stale);
    expect(result.error).toMatch(/newer/);
    expect(result.progress).toEqual(newer);
    expect(readCheckpoint(key).progress).toEqual(newer);
  });

  it('rejects same-millisecond conflicting sessions using the revision', () => {
    const session = selectCheckpointSession(null, now);
    const first = saveCheckpoint(key, null, 3, now, session).progress;
    const stale = saveCheckpoint(key, null, 1, now, session);
    expect(stale.error).toMatch(/newer/);
    expect(stale.progress).toEqual(first);
    expect(readCheckpoint(key).progress?.lastCorrect).toBe(3);
  });

  it('rejects invalid v2 metadata and preserves profile isolation', () => {
    const first = recordCheckpoint(null, 3, now)!;
    expect(parseCheckpointProgress({ ...first, anchorVariant: null })).toBeNull();
    expect(parseCheckpointProgress({ ...first, lastVariant: 'C' })).toBeNull();
    expect(parseCheckpointProgress({ ...first, legacy: 'yes' })).toBeNull();
    expect(parseCheckpointProgress({ ...first, revision: -1 })).toBeNull();
    store.set(key, JSON.stringify(first));
    expect(readCheckpoint(checkpointStorageKey('profile:b', 'graphs')).progress).toBeNull();
    expect(readCheckpoint(checkpointStorageKey('profile:a', 'trees')).progress).toBeNull();
  });

  it('leaves an exhausted revision untouched', () => {
    const first = recordCheckpoint(null, 3, now)!;
    const exhausted = { ...first, revision: Number.MAX_SAFE_INTEGER };
    store.set(key, JSON.stringify(exhausted));
    expect(saveCheckpoint(key, exhausted, 3, now + DAY).error).toMatch(/left untouched/);
    expect(JSON.parse(store.get(key)!)).toEqual(exhausted);
  });

  it('can persist a newer in-tab result after a temporary storage failure', () => {
    const saved = saveCheckpoint(key, null, 3, now).progress!;
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('blocked'); });
    const unsaved = saveCheckpoint(key, saved, 2, now).progress!;
    expect(unsaved.revision).toBe(saved.revision + 1);
    const recovered = saveCheckpoint(key, unsaved, 3, now + 1);
    expect(recovered.error).toBeNull();
    expect(readCheckpoint(key).progress).toEqual(recovered.progress);
  });
});
