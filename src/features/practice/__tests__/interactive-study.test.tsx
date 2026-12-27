import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import TopicStudyReader from '@/features/practice/components/TopicStudyReader';
import { INTERACTIVE_LESSONS } from '@/features/practice/study/interactive';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

describe('interactive study', () => {
  it('provides valid distinct choices and explanations for supported topics', () => {
    for (const [topic, levels] of Object.entries(INTERACTIVE_LESSONS)) {
      expect(PRACTICE_TOPICS.some(item => item.id === topic)).toBe(true);
      for (const lesson of Object.values(levels)) {
        expect(lesson.trace.length).toBeGreaterThanOrEqual(3);
        expect(lesson.choices).toHaveLength(3);
        expect(new Set(lesson.choices.map(choice => choice.text)).size).toBe(3);
        expect(lesson.choices[lesson.answer]?.explanation.length).toBeGreaterThan(10);
      }
    }
  });

  it('reveals a trace, explains wrong and right answers, and leaves mastery untouched', () => {
    const studied = vi.fn();
    const practice = vi.fn();
    const { rerender } = render(<TopicStudyReader topicId="implementation" level="foundation" studied={false}
      onStudied={studied} onPractice={practice} />);
    const example = screen.getByRole('region', { name: 'Interactive example' });
    expect(within(example).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(within(example).getByRole('button', { name: 'Show next step' }));
    fireEvent.click(within(example).getByRole('button', { name: 'Show next step' }));
    expect(within(example).getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(within(example).getByRole('button', { name: 'Restart example' }));
    expect(within(example).getAllByRole('listitem')).toHaveLength(1);
    const check = within(example).getByRole('button', { name: 'Check answer' });
    expect(check).toBeDisabled();
    fireEvent.click(within(example).getByRole('radio', { name: '8' }));
    fireEvent.click(check);
    expect(within(example).getByRole('status')).toHaveTextContent('Try again.');
    fireEvent.click(within(example).getByRole('radio', { name: '6' }));
    expect(within(example).queryByRole('status')).toBeNull();
    fireEvent.click(check);
    expect(within(example).getByRole('status')).toHaveTextContent('Correct.');
    expect(studied).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Practice this level' }));
    expect(practice).toHaveBeenCalledOnce();
    rerender(<TopicStudyReader topicId="graphs" level="foundation" studied={false} onStudied={studied} onPractice={practice} />);
    const next = screen.getByRole('region', { name: 'Interactive example' });
    expect(within(next).queryByRole('status')).toBeNull();
    expect(within(next).getByRole('button', { name: 'Check answer' })).toBeDisabled();
  });

  it('retains the existing reader for topics without an interactive example', () => {
    render(<TopicStudyReader topicId="sorting" level="advanced" studied={false} onStudied={vi.fn()} onPractice={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Interactive example' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Practice this level' })).toBeInTheDocument();
  });
});
