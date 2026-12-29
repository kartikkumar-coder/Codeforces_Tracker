import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/testing/setup';
import { PracticeHome } from '@/features/practice/components/PracticeHome';
import { nextTrainingTask } from '@/features/practice/model/practiceHome';
import type { DailyPlan } from '@/features/practice/model/trainingStore';

const plan: DailyPlan = { date: '2026-12-27', createdAt: 1, topicId: 'implementation', level: 'foundation', target: 1000,
  minutes: 30, done: [], tasks: [
    { id: 'study:implementation:foundation', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Read the lesson.' },
    { id: 'review:2000/A', kind: 'review', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Review is due.',
      problem: { contestId: 2000, index: 'A', name: 'Example' } },
    { id: 'practice:2001/A', kind: 'practice', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Practice the topic.',
      problem: { contestId: 2001, index: 'A', name: 'Another' } },
  ] };

describe('Practice home', () => {
  it('reports exposure only for the provided ready preview and disconnects its observer', () => {
    let notify!: (entries: IntersectionObserverEntry[]) => void;
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: (entries: IntersectionObserverEntry[]) => void) { notify = callback; }
      observe() {}
      disconnect = disconnect;
    });
    const onExposure = vi.fn();
    const props = { plan, canStart: true, onStart: vi.fn(), onLesson: vi.fn(), onComplete: vi.fn(() => true) };
    try {
      const view = render(<PracticeHome {...props} started={false} completed={[]} onExperimentExposure={onExposure} />);
      act(() => notify([{ isIntersecting: true, intersectionRatio: 0.05 } as IntersectionObserverEntry]));
      expect(onExposure).not.toHaveBeenCalled();
      act(() => notify([{ isIntersecting: true, intersectionRatio: 0.5 } as IntersectionObserverEntry]));
      expect(onExposure).toHaveBeenCalledOnce();
      view.unmount();
      expect(disconnect).toHaveBeenCalledOnce();
    } finally { vi.unstubAllGlobals(); }
  });
  it('shows study steps only in the opted-in preview', () => {
    const props = { plan, canStart: true, onStart: vi.fn(), onLesson: vi.fn(), onComplete: vi.fn(() => true) };
    const { rerender } = render(<PracticeHome {...props} started={false} completed={[]} />);
    expect(screen.queryByRole('list', { name: 'Session steps' })).not.toBeInTheDocument();
    rerender(<PracticeHome {...props} started={false} completed={[]} experimentGuidance />);
    expect(screen.getByRole('list', { name: 'Session steps' })).toHaveTextContent('Solve the recommended problem');
    rerender(<PracticeHome {...props} started completed={[]} experimentGuidance />);
    expect(screen.queryByRole('list', { name: 'Session steps' })).not.toBeInTheDocument();
  });

  it('starts the saved checklist only on request and offers a lesson while loading', () => {
    const onStart = vi.fn(), onLesson = vi.fn();
    const onComplete = vi.fn(() => true);
    const { rerender } = render(<PracticeHome plan={plan} started={false} completed={[]} canStart={false} onStart={onStart} onLesson={onLesson} onComplete={onComplete} />);
    expect(screen.getByRole('button', { name: 'Start today’s plan' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
    expect(onLesson).toHaveBeenCalledWith('implementation', 'foundation');
    rerender(<PracticeHome plan={plan} started={false} completed={[]} canStart onStart={onStart} onLesson={onLesson} onComplete={onComplete} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start today’s plan' }));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('resumes the first unfinished task and handles completion', () => {
    const props = { plan, started: true, canStart: true, onStart: vi.fn(), onLesson: vi.fn(), onComplete: vi.fn(() => true) };
    const { rerender } = render(<PracticeHome {...props} completed={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue lesson' }));
    expect(props.onLesson).toHaveBeenCalledWith('implementation', 'foundation');
    const done = [plan.tasks[0].id, plan.tasks[1].id];
    expect(nextTrainingTask(plan, done)?.id).toBe('practice:2001/A');
    rerender(<PracticeHome {...props} completed={done} />);
    expect(screen.getByRole('link', { name: 'Continue solving' })).toHaveAttribute('href', '/solve/2001/A?topic=implementation&from=home&level=foundation');
    rerender(<PracticeHome {...props} completed={plan.tasks.map(t => t.id)} />);
    expect(screen.getByText('Today’s session is complete')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review today’s plan' })).toBeEnabled();
  });

  it('confirms checklist-only tasks, focuses the next step and reports failed saves', () => {
    const onComplete = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    const props = { plan, started: true, canStart: true, onStart: vi.fn(), onLesson: vi.fn(), onComplete };
    const { rerender } = render(<PracticeHome {...props} completed={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark study task done' }));
    expect(screen.getByRole('alert')).toHaveTextContent('could not be confirmed');
    fireEvent.click(screen.getByRole('button', { name: 'Mark study task done' }));
    expect(onComplete).toHaveBeenLastCalledWith(plan.tasks[0].id);
    rerender(<PracticeHome {...props} completed={[plan.tasks[0].id]} />);
    expect(screen.getByRole('heading', { name: 'Review Example' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: /Mark .* task done/ })).not.toBeInTheDocument();
    rerender(<PracticeHome {...props} completed={[plan.tasks[0].id, plan.tasks[1].id]} />);
    expect(screen.getByRole('button', { name: 'Mark practice task done' })).toBeVisible();
  });
});
