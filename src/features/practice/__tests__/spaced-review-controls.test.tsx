import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { TrainingDashboard } from '@/features/practice/components/TrainingDashboard';
import { reviewFollowUp, reviewRecall } from '@/features/practice/model/reviewRecall';
import { createReview, dueReviews, gradeReview, updateReviewSchedule } from '@/features/practice/model/reviewScheduler';
import { emptyTrainingState, parseTrainingState } from '@/features/practice/model/trainingStore';
import type { CFProblem } from '@/shared/types';

const DAY = 86_400_000;
const problem = { contestId: 100, index: 'A', name: 'Example', rating: 1200 };
const card = createReview(problem, 'implementation', 'manual', 0);
const candidate: CFProblem = { ...problem, contestId: 101, type: 'PROGRAMMING', tags: ['implementation'] };

describe('review controls', () => {
  it('pauses, resumes and reschedules with revision guards and persists legacy cards', () => {
    const paused = updateReviewSchedule(card, { type: 'pause' }, DAY, 0);
    expect(paused).toMatchObject({ pausedAt: DAY, dueAt: DAY, revision: 1 });
    expect(dueReviews([paused], DAY)).toEqual([]);
    expect(gradeReview(paused, 'good', DAY, 1)).toBe(paused);
    expect(updateReviewSchedule(paused, { type: 'resume' }, DAY, 0)).toBe(paused);
    const resumed = updateReviewSchedule(paused, { type: 'resume' }, DAY, 1);
    expect(dueReviews([resumed], DAY)).toEqual([resumed]);
    const delayed = updateReviewSchedule(paused, { type: 'reschedule', days: 3 }, DAY, 1);
    expect(delayed).toMatchObject({ pausedAt: null, dueAt: 4 * DAY, revision: 2 });
    expect(parseTrainingState({ ...emptyTrainingState(), cards: [card, paused] })?.cards[0]).toEqual(paused);
    expect(parseTrainingState({ ...emptyTrainingState(), cards: [{ ...card, pausedAt: -1 }] })).toBeNull();
  });

  it('selects a different, matching, similarly rated problem and excludes known accepted work', () => {
    expect(reviewRecall(card)?.prompt).toBeTruthy();
    const problems = [{ ...candidate, contestId: 100 }, candidate, { ...candidate, contestId: 102, rating: 2000 },
      { ...candidate, contestId: 103, tags: ['strings'] }];
    expect(reviewFollowUp(card, problems, null)?.contestId).toBe(101);
    const accepted = { id: 1, contestId: 101, verdict: 'OK', problem: candidate } as never;
    expect(reviewFollowUp(card, problems, [accepted])).toBeNull();
  });

  it('limits the due queue, reveals recall and issues explicit schedule actions', () => {
    const cards = Array.from({ length: 7 }, (_, i) => createReview({ ...problem, contestId: 100 + i }, 'implementation', 'manual', 0));
    const schedule = vi.fn();
    const props = { plan: { date: '2026-01-01', createdAt: 0, topicId: 'implementation', level: 'foundation' as const,
      target: 1000, minutes: 60 as const, tasks: [], done: [] }, started: false, canStart: true, changed: false,
      minutes: 60 as const, cards, now: DAY, completed: [], automatic: [], onMinutes: vi.fn(), onStart: vi.fn(),
      onToggle: vi.fn(), onLesson: vi.fn(), onGrade: vi.fn(), onRemove: vi.fn(), onSchedule: schedule,
      problems: [candidate], submissions: null };
    const { rerender } = render(<TrainingDashboard {...props} />);
    const queue = screen.getByRole('region', { name: 'Spaced review' });
    expect(within(queue).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(within(queue).getAllByText('Recall the approach')[0]);
    expect(within(queue).getAllByText('Show hint').length).toBeGreaterThan(0);
    fireEvent.click(within(queue).getByRole('button', { name: 'Show all 7 due reviews' }));
    expect(within(queue).getAllByRole('listitem')).toHaveLength(7);
    fireEvent.click(within(queue).getAllByRole('button', { name: 'Pause review' })[0]);
    expect(schedule).toHaveBeenCalledWith('100/A', { type: 'pause' }, 0);
    const paused = updateReviewSchedule(cards[0], { type: 'pause' }, DAY, 0);
    rerender(<TrainingDashboard {...props} cards={[paused, ...cards.slice(1)]} />);
    fireEvent.click(within(queue).getByRole('button', { name: 'Paused' }));
    expect(within(queue).queryByRole('button', { name: 'Good' })).toBeNull();
    fireEvent.click(within(queue).getByRole('button', { name: 'Resume review' }));
    expect(schedule).toHaveBeenLastCalledWith('100/A', { type: 'resume' }, 1);
    fireEvent.click(within(queue).getByRole('button', { name: 'Reschedule in 3 days' }));
    expect(schedule).toHaveBeenLastCalledWith('100/A', { type: 'reschedule', days: 3 }, 1);
  });
});
