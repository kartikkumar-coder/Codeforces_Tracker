import { describe, expect, it } from 'vitest';
import { lastPracticeActivity, localDayDistance, returnPracticeTask, returnReview } from '@/features/practice/model/returnPractice';
import { createReview, updateReviewSchedule } from '@/features/practice/model/reviewScheduler';
import { emptyTrainingState, type DailyPlan } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

const day = 86_400_000;
const now = new Date(2026, 2, 16, 12).getTime();
const problem = (id: number) => ({ contestId: id, index: 'A', name: `Problem ${id}` });
const plan: DailyPlan = { date: '2026-03-16', createdAt: now, topicId: 'implementation', level: 'foundation', target: 1700,
  minutes: 60, done: ['study'], tasks: [
    { id: 'study', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Study' },
    { id: 'practice', kind: 'practice', topicId: 'implementation', level: 'foundation', minutes: 20, reason: 'Practice', problem: problem(3) },
  ] };

describe('return practice planning', () => {
  it('uses local calendar dates across DST and year boundaries', () => {
    expect(localDayDistance(new Date(2026, 2, 7, 23, 59).getTime(), new Date(2026, 2, 9, 0, 1).getTime())).toBe(2);
    expect(localDayDistance(new Date(2025, 11, 31, 23, 59).getTime(), new Date(2026, 0, 1, 0, 1).getTime())).toBe(1);
  });

  it('treats imported and paused cards as schedules, and ignores future activity', () => {
    const card = createReview(problem(1), 'implementation', 'accepted', now - 20 * day);
    const paused = updateReviewSchedule(card, { type: 'pause' }, now, card.revision);
    expect(lastPracticeActivity({ ...emptyTrainingState(), cards: [paused] }, null, now)).toBeNull();
    const sub = { creationTimeSeconds: (now - 2 * day) / 1000 } as CFSubmission;
    expect(lastPracticeActivity({ ...emptyTrainingState(), plan: { ...plan, createdAt: now + day } },
      [sub, { creationTimeSeconds: (now + day) / 1000 } as CFSubmission], now)).toBe(now - 2 * day);
    expect(lastPracticeActivity({ ...emptyTrainingState(), cards: [{ ...card, lastReviewedAt: now - day }] }, null, now)).toBe(now - day);
  });

  it('orders only due active cards without changing dates, including sparse queues', () => {
    const oldest = createReview(problem(1), 'sorting', 'manual', now - 10 * day);
    const topic = createReview(problem(2), 'implementation', 'manual', now - 3 * day);
    const paused = { ...createReview(problem(3), 'implementation', 'manual', now - 20 * day), pausedAt: now };
    const future = createReview(problem(4), 'implementation', 'manual', now);
    const cards = [future, topic, paused, oldest];
    const snapshot = JSON.stringify(cards);
    expect(returnReview(cards, now, 'implementation', 'oldest')).toBe(oldest);
    expect(returnReview(cards, now, 'implementation', 'topic')).toBe(topic);
    expect(returnReview([paused, future], now, 'implementation', 'topic')).toBeNull();
    expect(returnReview([oldest], now, 'missing', 'topic')).toBe(oldest);
    expect(JSON.stringify(cards)).toBe(snapshot);
  });

  it('reuses only unfinished plan problems without changing the saved target or marks', () => {
    const snapshot = JSON.stringify(plan);
    expect(returnPracticeTask(plan, plan.done)?.id).toBe('practice');
    expect(returnPracticeTask(plan, ['study', 'practice'])).toBeNull();
    expect(JSON.stringify(plan)).toBe(snapshot);
  });
});
