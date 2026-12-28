import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AlgorithmWalkthrough } from '@/features/practice/components/AlgorithmWalkthrough';
import TopicStudyReader from '@/features/practice/components/TopicStudyReader';

describe('algorithm walkthrough controls', () => {
  it('supports optional predictions without advancing or recording progress', () => {
    render(<AlgorithmWalkthrough topic="binary-search" />);
    const region = screen.getByRole('region', { name: 'Algorithm walkthrough' });
    const toggle = within(region).getByRole('button', { name: 'Predict the next step' });
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle).toHaveFocus();
    const question = within(region).getByRole('group', { name: 'What happens next?' });
    fireEvent.click(within(question).getByRole('button', { name: 'Initialize the interval' }));
    expect(within(question).getByRole('status')).toHaveTextContent('Try again');
    fireEvent.click(within(question).getByRole('button', { name: 'Move the right boundary' }));
    expect(within(question).getByRole('status')).toHaveTextContent('Correct.');
    expect(within(region).getByText(/Step 1 of/)).toBeVisible();
    fireEvent.click(within(region).getByRole('button', { name: 'Next step' }));
    expect(within(region).queryByRole('group', { name: 'What happens next?' })).not.toBeInTheDocument();
  });

  it('steps backwards and forwards, resets, and changes examples', () => {
    render(<AlgorithmWalkthrough topic="binary-search" />);
    const region = screen.getByRole('region', { name: 'Algorithm walkthrough' });
    const next = within(region).getByRole('button', { name: 'Next step' });
    const previous = within(region).getByRole('button', { name: 'Previous step' });
    expect(previous).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(previous);
    expect(within(region).getByText(/Step 1 of/)).toBeVisible();
    fireEvent.click(next);
    expect(within(region).getByText(/Step 2 of/)).toBeVisible();
    fireEvent.click(previous);
    fireEvent.click(next);
    fireEvent.click(within(region).getByRole('button', { name: 'Reset steps' }));
    expect(within(region).getByText(/Step 1 of/)).toBeVisible();
    fireEvent.change(within(region).getByLabelText('Example'), { target: { value: '2' } });
    expect(within(region).queryByText('Lower bound found')).not.toBeInTheDocument();
    fireEvent.click(next);
    expect(within(region).getByText('Lower bound found')).toBeVisible();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(next);
    expect(within(region).getByText(/Step 2 of 2/)).toBeVisible();
  });

  it('keeps the old trace on invalid input and applies valid input explicitly', () => {
    render(<AlgorithmWalkthrough topic="prefix-sums" />);
    const region = screen.getByRole('region', { name: 'Algorithm walkthrough' });
    fireEvent.click(within(region).getByText('Try your own input'));
    fireEvent.change(within(region).getByLabelText('Array values'), { target: { value: '4, -2, 7' } });
    fireEvent.change(within(region).getByLabelText('Left index'), { target: { value: '3' } });
    fireEvent.change(within(region).getByLabelText('Right index (exclusive)'), { target: { value: '1' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Run walkthrough' }));
    expect(within(region).getByRole('alert')).toHaveTextContent('half-open range');
    expect(within(region).getByText('Input.').closest('p')).toHaveTextContent('[3, 1, 4, 2]');
    fireEvent.change(within(region).getByLabelText('Left index'), { target: { value: '1' } });
    fireEvent.change(within(region).getByLabelText('Right index (exclusive)'), { target: { value: '3' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Run walkthrough' }));
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(region).getByText('Input.').closest('p')).toHaveTextContent('[4, -2, 7]');
    expect(within(region).getByLabelText('Example')).toHaveValue('custom');
    fireEvent.change(within(region).getByLabelText('Example'), { target: { value: '0' } });
    expect(within(region).getByText('Input.').closest('p')).toHaveTextContent('[3, 1, 4, 2]');
  });

  it('integrates only into supported reader topics and resets on topic change', () => {
    const props = { level: 'foundation' as const, studied: false, onStudied: vi.fn(), onPractice: vi.fn() };
    const view = render(<TopicStudyReader {...props} topicId="graphs" />);
    expect(screen.getByRole('region', { name: 'Algorithm walkthrough' })).toHaveTextContent('FIFO queue');
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    view.rerender(<TopicStudyReader {...props} topicId="two-pointers" />);
    expect(screen.getByText(/Step 1 of/)).toBeVisible();
    view.rerender(<TopicStudyReader {...props} topicId="implementation" />);
    expect(screen.getByRole('region', { name: 'Algorithm walkthrough' })).toHaveTextContent('counter');
    view.rerender(<TopicStudyReader {...props} topicId="unknown-topic" />);
    expect(screen.queryByRole('region', { name: 'Algorithm walkthrough' })).not.toBeInTheDocument();
    expect(props.onStudied).not.toHaveBeenCalled();
    expect(props.onPractice).not.toHaveBeenCalled();
  });
});
