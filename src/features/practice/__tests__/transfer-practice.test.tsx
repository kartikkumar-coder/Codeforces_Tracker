import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/testing/setup';
import { TransferPractice } from '@/features/practice/components/TransferPractice';

describe('partially worked practice', () => {
  it('provides feedback, permits retry and keeps independent practice explicit', () => {
    const practice = vi.fn();
    render(<TransferPractice topicId="sorting" onPractice={practice} />);
    expect(screen.getByRole('button', { name: 'Check example' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Only the endpoints' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check example' }));
    expect(screen.getByRole('status')).toHaveTextContent('Review the step');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Each adjacent pair' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check example' }));
    expect(screen.getByRole('status')).toHaveTextContent('Correct');
    expect(practice).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Choose an independent problem' }));
    expect(practice).toHaveBeenCalledOnce();
    expect(screen.getByText(/does not add a Codeforces verdict/)).toBeInTheDocument();
  });
});
