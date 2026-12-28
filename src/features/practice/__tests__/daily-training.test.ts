import { describe, expect, it } from 'vitest';
import { buildDailyPlan, suggestionReason, syncAcceptedReviews } from '@/features/practice/model/dailyTraining';
import { createReview, gradeReview } from '@/features/practice/model/reviewScheduler';
import { emptyTrainingState, localDay, mergeTrainingProgress, parseTrainingState, trainingStorageKey } from '@/features/practice/model/trainingStore';
import type { LearningProblem } from '@/features/practice/model/learning';
import type { CFSubmission } from '@/shared/types';

const DAY = 86_400_000;
const now = 40 * DAY;
const problem = (id: number, rating = 1200) => ({ contestId: id, index: 'A', name: 'Problem ' + id, rating, type: 'PROGRAMMING', tags: ['implementation'] });
const pick = (id: number, step: LearningProblem['step'], rating = 1200): LearningProblem => ({ problem: problem(id, rating), step, prior: 'new' });
const submission = (id: number, time: number, verdict = 'OK'): CFSubmission => ({
  id, contestId: id, creationTimeSeconds: time / 1000, relativeTimeSeconds: 0, problem: problem(id),
  author: { contestId: id, members: [{ handle: 'learner' }] }, programmingLanguage: 'C++17', verdict,
  testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0,
});

describe('daily training', () => {
  it('builds a bounded distinct plan with due review and stretch, and keeps inputs immutable', () => {
    const card = createReview(problem(1), 'implementation', 'accepted', now - DAY);
    const suggestions = [pick(1, 'Continue'), pick(2, 'Core practice'), pick(3, 'Warm-up'), pick(4, 'Stretch', 1400)];
    const plan = buildDailyPlan({ topicId: 'implementation', level: 'developing', target: 1200, minutes: 90, now, suggestions, cards: [card] });
    expect(plan.date).toBe(localDay(now));
    expect(plan.tasks.map(task => task.kind)).toEqual(['study', 'review', 'practice', 'practice', 'stretch']);
    expect(plan.tasks.reduce((sum, task) => sum + task.minutes, 0)).toBeLessThanOrEqual(90);
    expect(new Set(plan.tasks.map(task => task.id)).size).toBe(plan.tasks.length);
    expect(plan.tasks.filter(task => task.problem?.contestId === 1)).toHaveLength(1);
    expect(suggestions).toHaveLength(4);
  });
  it('handles empty and single-point pools without inventing problems', () => {
    const options = { topicId: 'implementation', level: 'foundation' as const, target: 800, minutes: 30 as const, now, cards: [] };
    expect(buildDailyPlan({ ...options, suggestions: [] }).tasks.map(task => task.kind)).toEqual(['study']);
    expect(buildDailyPlan({ ...options, suggestions: [pick(1, 'Stretch', 1000)] }).tasks).toHaveLength(1);
    expect(buildDailyPlan({ ...options, suggestions: [pick(1, 'Core practice')] }).tasks).toHaveLength(2);
  });
  it('explains saved and attempted picks using their actual evidence', () => {
    expect(suggestionReason({ ...pick(1, 'Continue'), prior: 'saved' }, 'Implementation', 1200)).toMatch(/saved/);
    expect(suggestionReason({ ...pick(1, 'Continue'), prior: 'attempted' }, 'Implementation', 1200)).toMatch(/attempted/);
    expect(suggestionReason(pick(1, 'Stretch', 1400), 'Implementation', 1200)).toMatch(/above/);
  });
  it('explains recommendations against the effective level target while retaining the preference', () => {
    const options = { topicId: 'implementation', level: 'advanced' as const, target: 3000,
      minutes: 60 as const, now, cards: [] };
    // Automatic topic limits and the selected level can put the effective target
    // far below the saved global preference. A manual target may remain 3000.
    const automatic = buildDailyPlan({ ...options, suggestionTarget: 1500,
      suggestions: [pick(1, 'Core practice', 1500)] });
    const manual = buildDailyPlan({ ...options, suggestionTarget: 3000,
      suggestions: [pick(2, 'Core practice', 3000)] });
    expect(automatic.target).toBe(3000);
    expect(automatic.effectiveTarget).toBe(1500);
    expect(automatic.tasks[1].reason).toMatch(/near your 1,500 target/);
    expect(manual.target).toBe(3000);
    expect(manual.effectiveTarget).toBe(3000);
    expect(manual.tasks[1].reason).toMatch(/near your 3,000 target/);
    const state = { ...emptyTrainingState(), plan: automatic };
    expect(parseTrainingState(JSON.parse(JSON.stringify(state)))?.plan).toMatchObject({ target: 3000, effectiveTarget: 1500 });
    const { effectiveTarget: _effectiveTarget, ...legacy } = automatic;
    expect(parseTrainingState({ ...state, plan: legacy })?.plan).toEqual(legacy);
    for (const effectiveTarget of [null, -1, 1500.5, '1500', 10001]) {
      expect(parseTrainingState({ ...state, plan: { ...automatic, effectiveTarget } })).toBeNull();
    }
  });
  it('normalizes persisted problem snapshots and avoids claiming distant picks are near the target', () => {
    const long = { ...pick(1, 'Core practice', 2200), problem: { ...problem(1, 2200), name: 'x'.repeat(300) } };
    const plan = buildDailyPlan({ topicId: 'implementation', level: 'advanced', target: 1500, minutes: 60, now,
      suggestions: [long], cards: [] });
    expect(plan.tasks[1].problem?.name).toHaveLength(200);
    expect(suggestionReason(long, 'Implementation', 1200)).toMatch(/rated 2,200/);
    expect(parseTrainingState({ ...emptyTrainingState(), plan })).not.toBeNull();
  });
  it('seeds recent distinct accepted problems once, preserves grades and honors dismissal', () => {
    const submissions = [submission(1, now - DAY), submission(1, now - 2 * DAY), submission(2, now - DAY, 'WRONG_ANSWER'),
      submission(3, now - 31 * DAY), submission(4, now + DAY)];
    const initial = syncAcceptedReviews(emptyTrainingState(), submissions, 'implementation', now);
    expect(initial.cards.map(card => card.problem.contestId)).toEqual([1]);
    expect(initial.cards[0].dueAt).toBe(now);
    const graded = gradeReview(initial.cards[0], 'good', now, 0);
    const state = { ...initial, cards: [graded] };
    expect(syncAcceptedReviews(state, submissions, 'implementation', now)).toBe(state);
    const removed = { ...state, cards: [], dismissed: ['1/A'] };
    expect(syncAcceptedReviews(removed, submissions, 'implementation', now).cards).toEqual([]);
  });
});

describe('training persistence', () => {
  it('round trips all stages and rejects corrupt or incomplete records without partial loss', () => {
    let card = createReview(problem(1), 'implementation', 'accepted', now);
    for (let i = 0; i < 6; i++) card = gradeReview(card, 'good', now + i, card.revision);
    const state = { ...emptyTrainingState(), cards: [card] };
    expect(parseTrainingState(JSON.parse(JSON.stringify(state)))?.cards[0].stage).toBe(6);
    expect(parseTrainingState({ version: 1 })).toBeNull();
    expect(parseTrainingState({ ...state, cards: [card, { ...card, stage: 99 }] })).toBeNull();
    expect(parseTrainingState({ ...state, journal: [{}] })).toBeNull();
  });
  it('keeps profile decisions when importing guest progress', () => {
    const card = createReview(problem(1), 'implementation', 'manual', now);
    const profile = { ...emptyTrainingState(), cards: [card] };
    const guest = { ...emptyTrainingState(), dismissed: ['1/A'] };
    const merged = mergeTrainingProgress(profile, guest);
    expect(merged.cards).toEqual([card]);
    expect(merged.dismissed).toEqual([]);
    expect(trainingStorageKey('account', 'Alice')).toBe(trainingStorageKey('account', 'alice'));
    expect(trainingStorageKey('account', 'alice')).not.toBe(trainingStorageKey(null, 'alice'));
  });
});
