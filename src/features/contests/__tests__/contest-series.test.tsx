import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { contestSeries } from '@/features/contests/contestSeries';
import { ContestHistoryCards } from '@/features/contests/components/ContestHistoryCards';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import type { CFRatingChange } from '@/shared/types';

function contest(contestId: number, contestName: string, oldRating: number, newRating: number): CFRatingChange {
  return { contestId, contestName, oldRating, newRating, rank: 10, handle: 'fixture',
    ratingUpdateTimeSeconds: 1_700_000_000 + contestId };
}

describe('contest series and changes', () => {
  it('matches division names, combined rounds, educational and global series', () => {
    expect([...contestSeries('Codeforces Round 10 (Div. 1 + Div. 2)')]).toEqual(['div1', 'div2']);
    expect([...contestSeries('Educational Codeforces Round 10')]).toEqual(['educational']);
    expect([...contestSeries('Codeforces Global Round 10')]).toEqual(['global']);
    expect([...contestSeries('Unclassified contest')]).toEqual([]);
  });

  it('does not present an unknown first rating change as a gain on mobile', () => {
    const contests = [contest(1, 'First', 0, 1500), contest(2, 'Second', 1500, 1450)];
    const deltas = new Map(computeContestDeltas(contests).map(delta => [delta.contestId, delta]));
    render(<ContestHistoryCards contests={contests} deltas={deltas} />);
    expect(screen.getByText('Change unknown')).toBeInTheDocument();
    expect(screen.queryByText('+1,500')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/decrease/)).toBeInTheDocument();
  });
});
