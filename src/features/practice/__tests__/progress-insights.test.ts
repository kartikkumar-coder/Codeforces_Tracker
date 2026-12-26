import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getInsightSuggestions, getProgressInsights } from '@/features/practice/model/progressInsights';
import { createReview } from '@/features/practice/model/reviewScheduler';
import { mergeReviewHistory, parseReviewHistory, recordReview, REVIEW_HISTORY_LIMIT, type ReviewHistory } from '@/features/practice/model/reviewHistory';
import { emptyTrainingState, mergeTrainingProgress, parseTrainingState } from '@/features/practice/model/trainingStore';
import type { CFProblem, CFSubmission } from '@/shared/types';

const DAY = 86_400_000;
const now = 1_800_000_000_000;
const topic = PRACTICE_TOPICS[0];
function problem(id: number, tags = ['implementation']): CFProblem {
  return { contestId: id, index: 'A', name: 'Problem ' + id, type: 'PROGRAMMING', rating: 1000, tags };
}
function submission(id: number, verdict = 'OK', age = 1, tags = ['implementation']): CFSubmission {
  const p = problem(id, tags);
  return { id, contestId: id, creationTimeSeconds: (now - age * DAY) / 1000, relativeTimeSeconds: 0, problem: p,
    author: { contestId: id, members: [{ handle: 'learner' }] }, programmingLanguage: 'C++17', verdict,
    testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
}
function result(submissions: CFSubmission[], days: 7 | 30 | 90 = 30) {
  return getProgressInsights({ days, now, submissions, records: [], cards: [] });
}

describe('progress insights', () => {
  it('uses distinct judged problems in the selected window and excludes pending, future and duplicate submissions', () => {
    const first = submission(1, 'WRONG_ANSWER');
    const accepted = { ...first, id: 100, verdict: 'OK' };
    const r = result([first, accepted, accepted, submission(2, 'TESTING'), submission(3, 'WRONG_ANSWER', 40),
      submission(4, 'OK', -1), submission(5, 'WRONG_ANSWER')], 7).insights;
    expect(r).toMatchObject({ judged: 2, accepted: 1, rate: 0.5, submissions: 3, coveredTopics: 1 });
    expect(r.topics[0]).toMatchObject({ judged: 2, accepted: 1, rate: 0.5 });
    expect(result([], 7).insights.rate).toBeNull();
    expect(result([submission(3, 'WRONG_ANSWER', 40)], 90).insights.judged).toBe(1);
  });

  it('keeps undated self reports separate and computes known due-cycle completion', () => {
    const card = createReview({ contestId: 2, index: 'A', name: 'Due' }, topic.id, 'manual', now - 3 * DAY);
    const done = { key: '1/A', topicId: topic.id, dueAt: now - 4 * DAY, reviewedAt: now - 2 * DAY, grade: 'good' as const };
    const r = getProgressInsights({ days: 7, now, submissions: [], records: [
      { topicId: topic.id, contestId: 3, index: 'A', name: 'Self', rating: 1000 },
      { topicId: topic.id, contestId: 3, index: 'A', name: 'Self', rating: 1000 },
    ], cards: [card, card], reviewHistory: { since: now - 5 * DAY, events: [done] } }).insights;
    expect(r).toMatchObject({ judged: 0, rate: null, selfReported: 1 });
    expect(r.reviews).toMatchObject({ completedInRange: 1, dueCycles: 2, completedCycles: 1, rate: 0.5, dueNow: 1 });
    expect(getProgressInsights({ days: 7, now, submissions: [], records: [], cards: [card] }).insights.reviews.rate).toBeNull();
  });

  it('requires fresh sufficient evidence and never suggests a level-crossing target', () => {
    const r = result([1, 2, 3, 4, 5].map(id => submission(id)));
    expect(getInsightSuggestions(r, 'stale', topic, 1000, 'developing')).toEqual([]);
    expect(getInsightSuggestions(r, 'partial', topic, 1000, 'developing')).toEqual([]);
    const suggestions = getInsightSuggestions(r, 'complete', topic, 1000, 'developing');
    expect(suggestions).toMatchObject([{ kind: 'target', target: 1100 }]);
    expect(getInsightSuggestions(r, 'complete', topic, 900, 'foundation')).toEqual([]);
    expect(getInsightSuggestions(result([1, 2].map(id => submission(id))), 'complete', topic, 1000, 'developing')).toEqual([]);
    const repeated = result([1, 2, 3, 4, 5].map(id => submission(id)).concat(submission(1)));
    expect(getInsightSuggestions(repeated, 'complete', topic, 1050, 'developing')[0]?.id).toBe(suggestions[0].id);
  });

  it('suggests a focused lesson only from observed low results', () => {
    const r = result([1, 2, 3].map(id => submission(id, 'WRONG_ANSWER', 1, ['binary search'])));
    expect(getInsightSuggestions(r, 'complete', topic, 1000, 'developing')).toMatchObject([{ kind: 'focus', topicId: 'binary-search' }]);
  });

  it('handles dense duplicate histories and keeps unrated results out of rating suggestions', () => {
    const dense = Array.from({ length: 5000 }, (_, i) => submission(i + 1));
    const unrated = dense.slice(0, 5).map(s => ({ ...s, problem: { ...s.problem, rating: undefined } }));
    const r = result([...dense, ...dense, ...unrated]);
    expect(r.insights).toMatchObject({ judged: 5000, accepted: 5000, submissions: 5000, rate: 1 });
    const noRatings = result(unrated);
    expect(noRatings.insights).toMatchObject({ judged: 5, accepted: 5, rate: 1 });
    expect(getInsightSuggestions(noRatings, 'complete', topic, 1000, 'developing')).toEqual([]);
  });
});

describe('review history', () => {
  it('records a cycle once, validates it and preserves it through guest import', () => {
    const card = createReview({ contestId: 1, index: 'A', name: 'Example' }, topic.id, 'manual', now - DAY);
    const history = recordReview(undefined, card, 'good', now);
    expect(recordReview(history, card, 'again', now + 1)).toBe(history);
    expect(parseReviewHistory(history)).toEqual(history);
    expect(parseReviewHistory({ ...history, events: [...history.events, ...history.events] })).toBeNull();
    expect(parseTrainingState({ ...emptyTrainingState(), reviewHistory: null })).toBeNull();
    expect(mergeTrainingProgress(emptyTrainingState(), { ...emptyTrainingState(), reviewHistory: history }).reviewHistory).toEqual(history);
  });

  it('bounds history and advances the coverage start when old events are removed', () => {
    const events: ReviewHistory['events'] = Array.from({ length: REVIEW_HISTORY_LIMIT + 1 }, (_, i) => ({
      key: `${i + 1}/A`, topicId: topic.id, dueAt: now + i, reviewedAt: now + i, grade: 'good',
    }));
    const merged = mergeReviewHistory({ since: now, events: events.slice(0, 500) }, { since: now, events: events.slice(500) })!;
    expect(merged.events).toHaveLength(REVIEW_HISTORY_LIMIT);
    expect(merged.since).toBe(now + 1);
    expect(parseReviewHistory(merged)).toEqual(merged);
  });
});
