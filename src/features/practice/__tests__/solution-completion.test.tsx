import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SolutionCompletion } from '@/features/practice/components/SolutionCompletion';
import TopicStudyReader from '@/features/practice/components/TopicStudyReader';
import { SOLUTION_COMPLETIONS } from '@/features/practice/study/solutionCompletions';

afterEach(cleanup);

describe('solution completion practice', () => {
  it('has one valid answer and progressive hints for every authored exercise', () => {
    for (const exercise of Object.values(SOLUTION_COMPLETIONS)) {
      expect(exercise.choices.filter(choice => choice.id === exercise.answer)).toHaveLength(1);
      expect(new Set(exercise.choices.map(choice => choice.id)).size).toBe(exercise.choices.length);
      expect(exercise.hints).toHaveLength(3);
    }
  });

  it('checks a choice, offers progressive hints and allows another attempt', () => {
    render(<SolutionCompletion exercise={SOLUTION_COMPLETIONS.implementation!} />);
    expect(screen.getByRole('button', { name: 'Check update' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('total ← x'));
    fireEvent.click(screen.getByRole('button', { name: 'Check update' }));
    expect(screen.getByRole('status')).toHaveTextContent('Try again. Replacing the total loses earlier positive values.');
    fireEvent.click(screen.getByRole('button', { name: 'Show a completion hint' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show next completion hint' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show next completion hint' }));
    expect(screen.getByRole('button', { name: 'Show next completion hint' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('total ← total + x'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check update' }));
    expect(screen.getByRole('status')).toHaveTextContent('Correct. Add each positive value');
  });

  it('shows the matching foundation exercise and resets choices when the topic changes', () => {
    const props = { studied: false, onStudied: vi.fn(), onPractice: vi.fn() };
    const { rerender } = render(<TopicStudyReader {...props} topicId="implementation" level="foundation" />);
    fireEvent.click(screen.getByLabelText('total ← total + x'));
    rerender(<TopicStudyReader {...props} topicId="binary-search" level="foundation" />);
    expect(screen.getByText('Complete the solution · Complete a lower-bound search')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check update' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('hi ← mid'));
    fireEvent.click(screen.getByRole('button', { name: 'Check update' }));
    expect(screen.getByRole('status')).toHaveTextContent('Correct. Keep mid');
    rerender(<TopicStudyReader {...props} topicId="binary-search" level="advanced" />);
    expect(screen.queryByRole('region', { name: 'Complete the solution' })).not.toBeInTheDocument();
    expect(props.onStudied).not.toHaveBeenCalled();
  });
});
