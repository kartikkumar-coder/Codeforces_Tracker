import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Solving } from '@/pages/Solving';
import { calculateProblemStats } from '@/lib/stats';

describe('Solving empty history', () => {
  it('explains the empty state without reporting a solve rate for zero attempts', () => {
    render(<Solving stats={calculateProblemStats([])} submissions={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent('No attempted problems');
    expect(screen.queryByText('Solve rate')).toBeNull();
  });
});
