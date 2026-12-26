import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { GoalPathPanel } from '@/features/practice/components/GoalPathPanel';
import { useLearningGoal } from '@/features/practice/model/learningGoal';
import { getDiagnosticQuestions } from '@/features/practice/model/goalLearningPath';
import type { TopicMastery } from '@/features/practice/model/mastery';

const storage = new Map<string, string>();
const open = vi.fn();
const masteries = new Map<string, TopicMastery>();

function Harness({ profile }: { profile: string }) {
  const goals = useLearningGoal('goals:' + profile);
  return <GoalPathPanel goal={goals.goal} diagnostic={goals.diagnostic} masteries={masteries}
    onGoal={goals.setGoal} onDiagnostic={goals.setDiagnostic} onOpen={open} />;
}

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  open.mockClear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('goal path workflow', () => {
  it('sets a topic goal, opens its prerequisite and preserves the goal per profile', () => {
    const { rerender } = render(<Harness key="a" profile="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'Set learning goal' }));
    fireEvent.change(screen.getByLabelText('Goal type'), { target: { value: 'topic' } });
    fireEvent.change(screen.getByLabelText('Target topic'), { target: { value: 'binary-search' } });
    fireEvent.change(screen.getByLabelText('Weekly study time'), { target: { value: '180' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    expect(screen.getByText(/Topic goal Binary search · 180 minutes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Study next/ }));
    expect(open).toHaveBeenCalledWith('implementation', 'foundation');
    rerender(<Harness key="b" profile="b" />);
    expect(screen.getByRole('button', { name: 'Set learning goal' })).toBeInTheDocument();
    rerender(<Harness key="a" profile="a" />);
    expect(screen.getByText(/Topic goal Binary search/)).toBeInTheDocument();
  });

  it('supports a partial diagnostic without changing mastery or requiring completion', () => {
    render(<Harness profile="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'Set learning goal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start optional diagnostic' }));
    const question = getDiagnosticQuestions({ kind: 'rating', rating: 1400 })[0];
    const field = screen.getByRole('group', { name: question.prompt });
    fireEvent.click(within(field).getAllByRole('radio')[question.correctIndex]);
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(screen.getByText(/Correct\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stop and save answers' }));
    expect(screen.getByText(/Last diagnostic · 1 of 1 correct · low confidence/)).toBeInTheDocument();
    expect(JSON.parse(storage.get('goals:a')!).diagnostic.answers).toHaveLength(1);
  });
});
