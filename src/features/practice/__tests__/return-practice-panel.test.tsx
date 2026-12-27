import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { ReturnPracticePanel } from '@/features/practice/components/ReturnPracticePanel';
import { createReview } from '@/features/practice/model/reviewScheduler';
import { emptyTrainingState, type DailyPlan } from '@/features/practice/model/trainingStore';

const day = 86_400_000;
const now = new Date(2026, 11, 28, 12).getTime();
const problem = (id: number) => ({ contestId: id, index: 'A', name: `Problem ${id}` });
const plan: DailyPlan = { date: '2026-12-01', createdAt: now - 15 * day, topicId: 'implementation',
  level: 'foundation', target: 1700, minutes: 60, done: [], tasks: [
    { id: 'practice:3/A', kind: 'practice', topicId: 'implementation', level: 'foundation', minutes: 20,
      reason: 'Practice', problem: problem(3) },
  ] };
const oldest = createReview(problem(1), 'sorting', 'manual', now - 12 * day);
const topic = createReview(problem(2), 'implementation', 'manual', now - 3 * day);
const paused = { ...createReview(problem(4), 'implementation', 'manual', now - 20 * day), pausedAt: now };
const training = { ...emptyTrainingState(), plan, cards: [topic, paused, oldest] };

describe('return practice panel', () => {
  it('leaves the primary daily session uncluttered for a first-time learner', () => {
    render(<ReturnPracticePanel training={emptyTrainingState()} plan={{ ...plan, createdAt: now + day }} completed={[]}
      submissions={null} now={now} canUsePreview onGrade={vi.fn()} onLesson={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Start a short session' })).not.toBeInTheDocument();
  });

  it('offers an optional small session, reorders only the view and grades explicitly', () => {
    const onGrade = vi.fn(() => true);
    const onLesson = vi.fn();
    render(<ReturnPracticePanel training={training} plan={plan} completed={[]} submissions={null} now={now}
      canUsePreview onGrade={onGrade} onLesson={onLesson} />);
    const panel = screen.getByRole('region', { name: 'Return to practice' });
    expect(onGrade).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Start a short session' }));
    expect(within(panel).getByRole('heading', { name: 'Return to practice' })).toHaveFocus();
    expect(within(panel).getByRole('link', { name: /Problem 1/ })).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText('Review priority for this session'), { target: { value: 'topic' } });
    expect(within(panel).getByRole('link', { name: /Problem 2/ })).toBeInTheDocument();
    expect(onGrade).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Open lesson' }));
    expect(onLesson).toHaveBeenCalledWith('implementation', 'foundation');
    expect(within(panel).getByRole('link', { name: /Problem 3/ })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Good' }));
    expect(onGrade).toHaveBeenCalledTimes(1);
    expect(onGrade).toHaveBeenCalledWith('2/A', 'good', 0, topic.dueAt);
    expect(within(panel).getByRole('status')).toHaveTextContent('Review recorded');
    fireEvent.click(within(panel).getByRole('button', { name: 'Finish short session' }));
    expect(within(panel).getByRole('button', { name: 'Start a short session' })).toHaveFocus();
    expect(training.cards.map(card => card.dueAt)).toEqual([topic.dueAt, paused.dueAt, oldest.dueAt]);
    expect(plan.target).toBe(1700);
  });

  it('does not grade a card changed elsewhere and handles paused or empty queues', () => {
    const onGrade = vi.fn(() => true);
    const props = { training, plan, completed: [], submissions: null, now, canUsePreview: false, onGrade, onLesson: vi.fn() };
    const view = render(<ReturnPracticePanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start a short session' }));
    view.rerender(<ReturnPracticePanel {...props} training={{ ...training, cards: [{ ...oldest, pausedAt: now, revision: 1 }, paused] }} />);
    expect(screen.getByText(/no longer available in this session/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Good' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh suggestion' }));
    expect(screen.getByText('No active reviews are due. Continue with the lesson or practice.')).toBeInTheDocument();
    expect(screen.getByText('Problem suggestions are still unavailable or loading.')).toBeInTheDocument();
    expect(onGrade).not.toHaveBeenCalled();
  });

  it('offers a session with unknown activity and reports unconfirmed storage', () => {
    const onGrade = vi.fn(() => false);
    render(<ReturnPracticePanel training={{ ...emptyTrainingState(), cards: [oldest] }} plan={plan} completed={[]}
      submissions={null} now={now} canUsePreview onGrade={onGrade} onLesson={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Short practice session' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start a short session' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hard' }));
    expect(screen.getByRole('alert')).toHaveTextContent('could not be confirmed');
    expect(screen.queryByText('Review recorded.')).not.toBeInTheDocument();
  });
});
