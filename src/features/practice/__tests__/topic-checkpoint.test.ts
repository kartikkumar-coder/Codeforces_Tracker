import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import {
  CHECKPOINT_FIRST_REVIEW_MS as DAY, CHECKPOINT_REPEAT_REVIEW_MS as WEEK,
  checkpointNextDue, checkpointStorageKey, getCheckpointQuestions, parseCheckpointProgress,
  readCheckpoint, recordCheckpoint, saveCheckpoint,
} from '@/features/practice/model/topicCheckpoint';

const start = 1_700_000_000_000;
const storage = new Map<string, string>();
const key = checkpointStorageKey('profile:a', 'graphs');

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => storage.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { storage.set(k, v); });
});

describe('topic checkpoints', () => {
  it('covers every curriculum topic with three valid, distinct questions and options', () => {
    for (const topic of PRACTICE_TOPICS) {
      const questions = getCheckpointQuestions(topic.id);
      expect(questions, topic.id).toHaveLength(3);
      expect(new Set(questions.map(q => q.prompt)).size).toBe(3);
      for (const q of questions) {
        expect(new Set(q.options).size).toBe(3);
        expect(q.options[q.correctIndex]).toBeTruthy();
        expect(q.explanation.length).toBeGreaterThan(15);
      }
    }
    expect(getCheckpointQuestions('unknown')).toEqual([]);
  });

  it('requires a full correct attempt and a spaced repeat before advancing the review date', () => {
    const partial = recordCheckpoint(null, 2, start)!;
    expect(checkpointNextDue(partial)).toBeNull();
    const first = recordCheckpoint(partial, 3, start + 1)!;
    expect(checkpointNextDue(first)).toBe(start + 1 + DAY);
    const immediate = recordCheckpoint(first, 3, start + 2)!;
    expect(immediate.firstPassAt).toBe(start + 1);
    expect(immediate.lastRecallAt).toBeNull();
    const recall = recordCheckpoint(immediate, 3, start + 1 + DAY)!;
    expect(recall.lastRecallAt).toBe(start + 1 + DAY);
    expect(checkpointNextDue(recall)).toBe(start + 1 + DAY + WEEK);
    const early = recordCheckpoint(recall, 3, start + 2 + DAY)!;
    expect(early.lastRecallAt).toBe(recall.lastRecallAt);
    const later = recordCheckpoint(early, 3, start + 1 + DAY + WEEK)!;
    expect(later.lastRecallAt).toBe(start + 1 + DAY + WEEK);
    const failed = recordCheckpoint(later, 1, start + 2 + DAY + WEEK)!;
    expect(failed.firstPassAt).toBeNull();
    expect(failed.lastRecallAt).toBeNull();
    expect(checkpointNextDue(failed)).toBeNull();
  });

  it('rejects malformed and backwards timestamps without fabricating evidence', () => {
    const first = recordCheckpoint(null, 3, start)!;
    expect(recordCheckpoint(first, 2, start - 1)).toBe(first);
    expect(recordCheckpoint(first, 4, start + 1)).toBe(first);
    expect(recordCheckpoint(null, 3, NaN)).toBeNull();
    expect(parseCheckpointProgress({ ...first, lastCorrect: 2 })).toBeNull();
    expect(parseCheckpointProgress({ ...first, lastRecallAt: start + 1 })).toBeNull();
    expect(parseCheckpointProgress({ ...first, firstPassAt: start + 1 })).toBeNull();
    expect(parseCheckpointProgress(first)).toEqual(first);
  });

  it('isolates profiles and refuses to overwrite unreadable or newer stored data', () => {
    const other = checkpointStorageKey('profile:b', 'graphs');
    expect(other).not.toBe(key);
    expect(saveCheckpoint(key, null, 3, start).error).toBeNull();
    expect(readCheckpoint(other).progress).toBeNull();
    const newer = saveCheckpoint(key, null, 2, start + 10).progress;
    const stale = saveCheckpoint(key, null, 3, start + 1);
    expect(stale.progress).toEqual(newer);
    expect(stale.error).toMatch(/newer/);
    storage.set(key, '{bad');
    expect(saveCheckpoint(key, null, 3, start + 20).error).toBeTruthy();
    expect(storage.get(key)).toBe('{bad');
  });

  it('keeps a result in memory when browser storage is denied', () => {
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('blocked'); });
    const result = saveCheckpoint(key, null, 3, start);
    expect(result.progress?.lastCorrect).toBe(3);
    expect(result.error).toMatch(/tab only/);
  });
});
