import { describe, expect, it } from 'vitest';
import { completionContinuation, lastPracticeActivity, localDayDistance, returnPracticeTask, returnReview } from '@/features/practice/model/returnPractice';
import { createReview, updateReviewSchedule } from '@/features/practice/model/reviewScheduler';
import { emptyTrainingState, type DailyPlan } from '@/features/practice/model/trainingStore';
import type { CFProblem, CFSubmission } from '@/shared/types';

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

  it('excludes all planned and completed problems before ranking another problem for the saved plan', () => {
    const candidates: CFProblem[] = Array.from({ length: 10 }, (_, index) => ({
      contestId: index + 1, index: 'A', name: `Exercise ${index + 1}`, type: 'PROGRAMMING', rating: 900, tags: ['implementation'],
    }));
    const tasks = candidates.slice(0, 6).map(item => ({ id: `task-${item.contestId}`, kind: 'practice' as const,
      topicId: 'implementation', level: 'foundation' as const, minutes: 5, reason: 'Practice',
      problem: { contestId: item.contestId!, index: item.index, name: item.name, rating: item.rating } }));
    const saved: DailyPlan = { ...plan, effectiveTarget: 900, tasks, done: tasks.map(task => task.id) };
    const accepted = { contestId: 7, problem: candidates[6], verdict: 'OK' } as CFSubmission;
    const records = [{ topicId: 'sorting', contestId: 8, index: 'A', name: 'Done', rating: 900 }];
    const before = JSON.stringify(saved);
    const pick = completionContinuation(saved, saved.done, [...candidates, { ...candidates[0], contestId: 99, rating: 1200 }], [accepted], [], records);
    expect(pick).toMatchObject({ topicId: 'implementation', level: 'foundation', target: 900, problem: { contestId: 9, index: 'A' } });
    expect(completionContinuation(saved, saved.done.slice(1), candidates, [], [], [])).toBeNull();
    expect(completionContinuation(saved, saved.done, candidates.slice(0, 8), [accepted], [], records)).toBeNull();
    expect(JSON.stringify(saved)).toBe(before);
  });

  it('bounds a legacy plan target to its saved level when effectiveTarget is missing', () => {
    const saved = { ...plan, done: ['study', 'practice'] };
    const candidates: CFProblem[] = [
      { contestId: 4, index: 'A', name: 'Foundation', type: 'PROGRAMMING', rating: 900, tags: ['implementation'] },
      { contestId: 5, index: 'A', name: 'Developing', type: 'PROGRAMMING', rating: 1100, tags: ['implementation'] },
    ];
    expect(completionContinuation(saved, saved.done, candidates, [], [], []))
      .toMatchObject({ topicId: 'implementation', level: 'foundation', target: 900, problem: { contestId: 4 } });
    expect(saved.target).toBe(1700);
    expect(saved.effectiveTarget).toBeUndefined();
  });

  it('ranks fresh continuation problems near the saved target rather than by warm-up order', () => {
    const saved = { ...plan, effectiveTarget: 900, done: ['study', 'practice'] };
    const candidates: CFProblem[] = [800, 900].map((rating, index) => ({
      contestId: index + 10, index: 'A', name: `Problem ${index}`, type: 'PROGRAMMING', rating, tags: ['implementation'],
    }));
    expect(completionContinuation(saved, saved.done, candidates, [], [], []))
      .toMatchObject({ target: 900, problem: { contestId: 11, rating: 900 } });
  });

  it('resumes saved and attempted work while excluding solves known only to the queue', () => {
    const saved = { ...plan, effectiveTarget: 900, done: ['study', 'practice'] };
    const candidates: CFProblem[] = [800, 900, 900, 900].map((rating, index) => ({
      contestId: index + 10, index: 'A', name: `Problem ${index}`, type: 'PROGRAMMING', rating, tags: ['implementation'],
    }));
    const attempted = { contestId: 11, problem: candidates[1], verdict: 'WRONG_ANSWER' } as CFSubmission;
    const queue = [{ contestId: 10, index: 'A', solved: false }, { contestId: 12, index: 'A', solved: true }];
    expect(completionContinuation(saved, saved.done, candidates, [attempted], queue, []))
      .toMatchObject({ problem: { contestId: 10 } });
    expect(completionContinuation(saved, saved.done, candidates, [attempted], queue.slice(1), []))
      .toMatchObject({ problem: { contestId: 11 } });
    expect(completionContinuation(saved, saved.done, candidates.slice(2), [], queue.slice(1), []))
      .toMatchObject({ problem: { contestId: 13 } });
    expect(completionContinuation(saved, saved.done, candidates.slice(2, 3), [], queue.slice(1), [])).toBeNull();
  });
});
