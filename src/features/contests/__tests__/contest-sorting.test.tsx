import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Contests } from '@/features/contests/Contests';
import type { CFRatingChange } from '@/shared/types';

vi.mock('@/shared/hooks/useCompactLayout', () => ({ useCompactLayout: () => false }));
vi.mock('@/shared/components/charts', () => ({ RatingChart: () => <div /> }));
vi.mock('@/shared/hooks/useMotionPolicy', () => ({ useMotionPolicy: () => ({ level: 'off', duration: () => 0 }) }));
vi.mock('@/features/contests/components/ContestsShortcuts', () => ({ ContestsShortcuts: () => null }));

const history: CFRatingChange[] = Array.from({ length: 16 }, (_, index) => ({
  contestId: index + 1, contestName: 'Round ' + (index + 1), handle: 'fixture',
  rank: 16 - index, ratingUpdateTimeSeconds: 1_700_000_000 + index,
  oldRating: 1000, newRating: 1100 + index,
}));

describe('contest history sorting', () => {
  it('exposes native sort buttons and resets pagination on a new sort', () => {
    render(<Contests ratingHistory={history} contests={[]} />);
    const date = screen.getByRole('columnheader', { name: 'Date' });
    const rank = screen.getByRole('columnheader', { name: 'Rank' });
    expect(date).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText(/Page 2 of 2/)).toBeVisible();
    const button = within(rank).getByRole('button', { name: 'Rank' });
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(rank).toHaveAttribute('aria-sort', 'ascending');
    expect(date).not.toHaveAttribute('aria-sort');
    expect(screen.getByText(/Page 1 of 2/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'View standings for Round 16' })).toBeVisible();
    fireEvent.click(button);
    expect(rank).toHaveAttribute('aria-sort', 'descending');
  });
});
