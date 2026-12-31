import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { tagStudySuggestions, type TagResult } from '@/features/analytics/model/tagStudySuggestions';
import { TagStudySuggestion } from '@/features/analytics/components/overview/solving/TagStudySuggestion';

const tag = (name: string, solved: number, attempted: number): TagResult => ({ tag: name, solved, attempted, solveRate: 99 });

describe('tag study suggestions', () => {
  it('requires enough distinct problems and computes the rate from counts', () => {
    expect(tagStudySuggestions([tag('small', 0, 4), tag('half', 3, 6), tag('invalid', 8, 5),
      tag('sorting', 2, 5), tag('graphs', 0, 7), tag('bad', -1, 8)]))
      .toEqual([{ tag: 'graphs', solved: 0, attempted: 7, solveRate: 0 },
        { tag: 'sorting', solved: 2, attempted: 5, solveRate: 40 }]);
  });

  it('shows no lesson recommendation for small or unmapped samples', () => {
    render(<TagStudySuggestion tags={[tag('implementation', 0, 4), tag('unmapped', 0, 8)]} />);
    expect(screen.getByText(/No lesson suggestion has enough matching evidence/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Lesson topic' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Practice' })).toHaveAttribute('href', '/practice');
  });

  it('explains the sample and lets the learner choose another topic without changing a target', () => {
    const onTopic = vi.fn();
    window.addEventListener('cf-tracker:practice-topic', onTopic);
    try {
      render(<TagStudySuggestion tags={[tag('implementation', 1, 5), tag('sortings', 2, 6)]} />);
      expect(screen.getByText('1 of 5 distinct problems solved (20.0%).')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Tag to review'), { target: { value: 'sortings' } });
      expect(screen.getByText('2 of 6 distinct problems solved (33.3%).')).toBeInTheDocument();
      expect(screen.getByLabelText('Lesson topic')).toHaveValue('sorting');
      fireEvent.change(screen.getByLabelText('Lesson topic'), { target: { value: 'binary-search' } });
      fireEvent.click(screen.getByRole('link', { name: 'Open Binary search lesson' }));
      expect((onTopic.mock.calls[0][0] as CustomEvent).detail).toBe('binary-search');
    } finally {
      window.removeEventListener('cf-tracker:practice-topic', onTopic);
    }
  });
});
