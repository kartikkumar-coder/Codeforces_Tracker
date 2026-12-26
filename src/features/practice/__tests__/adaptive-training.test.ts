import { describe, expect, it } from 'vitest';
import { getAdaptiveRecommendation } from '@/features/practice/model/adaptiveTraining';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { createReview, gradeReview } from '@/features/practice/model/reviewScheduler';
import type { CFSubmission } from '@/shared/types';

const DAY = 86_400_000;
const now = 40 * DAY;
const topic = PRACTICE_TOPICS[0];
const problem = (id: number, rating = 1200) => ({
  contestId: id, index: 'A', name: 'Problem ' + id, rating, type: 'PROGRAMMING', tags: ['implementation'],
});
const submission = (id: number, verdict = 'OK', time = now - DAY): CFSubmission => ({
  id, contestId: id, creationTimeSeconds: time / 1000, relativeTimeSeconds: 0, problem: problem(id),
  author: { contestId: id, members: [{ handle: 'learner' }] }, programmingLanguage: 'C++17', verdict,
  testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0,
});
const run = (submissions: CFSubmission[] = [], overrides: Partial<Parameters<typeof getAdaptiveRecommendation>[0]> = {}) =>
  getAdaptiveRecommendation({ topic, baseline: 1200, submissions, records: [], cards: [], now, ...overrides });

describe('adaptive training', () => {
  it('keeps the baseline with empty, sparse, stale or unknown evidence', () => {
    expect(run()).toMatchObject({ target: 1200, confidence: 'low', sampleSize: 0 });
    const result = run([
      submission(1, 'WRONG_ANSWER'), submission(2, 'WRONG_ANSWER'),
      submission(3, 'TESTING'), submission(4, 'UNKNOWN'), submission(5, 'FAILED'),
      submission(6, 'OK', now - 31 * DAY), submission(7, 'OK', now + DAY),
    ]);
    expect(result).toMatchObject({ target: 1200, confidence: 'low', sampleSize: 2 });
    expect(result.reason).toMatch(/Not enough/);
  });

  it('counts distinct matching rated programming problems and accepts the 30-day boundary', () => {
    const entries = [
      submission(1, 'WRONG_ANSWER'), submission(1, 'OK', now - 2 * DAY),
      submission(1, 'WRONG_ANSWER', now), submission(2, 'OK', now - 30 * DAY),
      { ...submission(3), problem: { ...problem(3), type: 'QUESTIONNAIRE' } },
      { ...submission(4), problem: { ...problem(4), tags: ['math'] } },
      { ...submission(5), problem: { ...problem(5), rating: undefined } },
      { ...submission(6), problem: problem(6, 1600) },
      { ...submission(7), contestId: 0 },
    ];
    const result = run(entries);
    expect(result).toMatchObject({ target: 1200, sampleSize: 2 });
    expect(result.reason).toMatch(/2 of 2/);
    expect(run([...entries].reverse())).toEqual(result);
  });

  it('adjusts gradually for success and repeated failures', () => {
    expect(run(Array.from({ length: 5 }, (_, i) => submission(i + 1))))
      .toMatchObject({ target: 1300, confidence: 'medium', sampleSize: 5 });
    expect(run(Array.from({ length: 10 }, (_, i) => submission(i + 1))))
      .toMatchObject({ target: 1400, confidence: 'high', sampleSize: 10 });
    expect(run(Array.from({ length: 6 }, (_, i) => submission(i + 1, 'WRONG_ANSWER'))))
      .toMatchObject({ target: 1000, confidence: 'medium', sampleSize: 6 });
    expect(run([submission(1), submission(2, 'WRONG_ANSWER'), submission(3, 'WRONG_ANSWER')]))
      .toMatchObject({ target: 1100, confidence: 'low', sampleSize: 3 });
  });

  it('uses recent review difficulty without treating self reports as accepted results', () => {
    const record = { topicId: topic.id, contestId: 30, index: 'A', name: 'Self report', rating: 1200 };
    const card = (id: number) => gradeReview(createReview(problem(id), topic.id, 'manual', now - DAY), 'again', now, 0);
    const a = card(20);
    const b = card(21);
    const successes = Array.from({ length: 5 }, (_, i) => submission(i + 1));
    expect(run([], { records: [record, record] })).toMatchObject({ target: 1200, sampleSize: 0 });
    expect(run([], { records: [record, record] }).reason).toMatch(/1 self-reported/);
    const result = run(successes, { cards: [a, a, b], records: [record, record] });
    expect(result).toMatchObject({ target: 1100, sampleSize: 5 });
    expect(result.reason).toMatch(/2 recent reviews/);
    const newer = gradeReview({ ...a, lastReviewedAt: now - DAY }, 'good', now, a.revision);
    expect(run(successes, { cards: [a, newer] }).target).toBe(1300);
    expect(run(successes, { cards: [newer, a] })).toEqual(run(successes, { cards: [a, newer] }));
    expect(run(successes, { cards: [{ ...a, lastReviewedAt: now - 31 * DAY }] }).target).toBe(1300);
  });

  it('bounds and rounds targets while remaining deterministic on dense histories', () => {
    const history = Array.from({ length: 10000 }, (_, i) => submission(i % 40 + 1, i % 3 ? 'OK' : 'WRONG_ANSWER'));
    const copy = [...history];
    const result = run(history);
    expect(result).toMatchObject({ target: 1400, confidence: 'high', sampleSize: 40 });
    expect(run([...history].reverse())).toEqual(result);
    expect(history).toEqual(copy);
    expect(run([], { baseline: 1 }).target).toBe(800);
    expect(run([], { baseline: 9999 }).target).toBe(3500);
    expect(run([], { baseline: 1249 }).target).toBe(1200);
    expect(run([], { baseline: NaN }).target).toBe(800);
    expect(run([], { baseline: 3400, submissions: history.map(s => ({ ...s, problem: { ...s.problem, rating: 3400 } })) }).target).toBe(3500);
    expect(run([], { baseline: 800, submissions: history.map(s => ({ ...s, verdict: 'WRONG_ANSWER', problem: { ...s.problem, rating: 800 } })) }).target).toBe(800);
  });
});
