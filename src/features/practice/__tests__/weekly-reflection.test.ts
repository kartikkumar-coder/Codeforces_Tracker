import { describe, expect, it } from 'vitest';
import { weeklyReflection } from '@/features/practice/model/weeklyReflection';
import type { MistakeEntry } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

const start = 1_800_000_000_000;
const now = start + 86_400_000;
const problem = { contestId: 123, index: 'A', name: 'Graph example', type: 'PROGRAMMING', tags: ['graphs'], rating: 1200 };
const submission = (id: number, verdict: string, time = now): CFSubmission => ({
  id, contestId: 123, creationTimeSeconds: time / 1000, relativeTimeSeconds: 0,
  problem, author: { contestId: 123, members: [{ handle: 'fixture' }] },
  programmingLanguage: 'C++17', verdict, testset: 'TESTS', passedTestCount: 0,
  timeConsumedMillis: 0, memoryConsumedBytes: 0,
});
const entry = (id: string, updatedAt: number, resolved = false): MistakeEntry => ({
  id, topicId: 'graphs', category: 'Approach', note: 'Private note', resolved,
  createdAt: updatedAt, updatedAt,
});

describe('weekly reflection', () => {
  it('prefers the most recent open journal entry from this week', () => {
    const result = weeklyReflection(start, now, [
      entry('old', start - 1), entry('open', start), entry('resolved', now, true), entry('future', now + 1),
    ], [submission(1, 'WRONG_ANSWER')]);
    expect(result).toMatchObject({ topicId: 'graphs', source: 'journal', category: 'Approach' });
    expect(result).not.toHaveProperty('note');
  });

  it('suggests a matching topic for an unaccepted judged attempt without claiming a cause', () => {
    expect(weeklyReflection(start, now, [], [submission(1, 'WRONG_ANSWER')]))
      .toMatchObject({ topicId: 'graphs', source: 'judged', problem: { contestId: 123, index: 'A' } });
    expect(weeklyReflection(start, now, [], [submission(1, 'WRONG_ANSWER'), submission(2, 'OK')])).toBeNull();
  });

  it('leaves rest days, future, pending and unclassified attempts without a suggestion', () => {
    const unclassified = { ...submission(3, 'WRONG_ANSWER'), problem: { ...problem, tags: [] } };
    expect(weeklyReflection(start, now, [], [])).toBeNull();
    expect(weeklyReflection(start, now, [], [submission(1, 'TESTING'), submission(2, 'WRONG_ANSWER', now + 1000), unclassified])).toBeNull();
    expect(weeklyReflection(start, now, [], [submission(4, 'WRONG_ANSWER', start - 1000)])).toBeNull();
  });

  it('uses an explicit preferred topic only when the problem matches it', () => {
    const overlap = { ...submission(1, 'WRONG_ANSWER'), problem: { ...problem, tags: ['graphs', 'implementation'] } };
    expect(weeklyReflection(start, now, [], [overlap], 'graphs')?.topicId).toBe('graphs');
    expect(weeklyReflection(start, now, [], [overlap], 'unrelated')?.topicId).toBe('implementation');
  });
});