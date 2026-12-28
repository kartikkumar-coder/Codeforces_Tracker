import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { ContestStatCards } from '@/features/contests/components/ContestStatCards';
import type { CFRatingChange } from '@/shared/types';

const singleContest: CFRatingChange = {
  contestId: 101,
  contestName: 'One rated round',
  handle: 'example',
  rank: 42,
  ratingUpdateTimeSeconds: 1_700_000_000,
  oldRating: 1000,
  newRating: 1500,
};

describe('ContestStatCards', () => {
  it('counts a known first-contest change and leaves an unknown one out', () => {
    const { container, rerender } = render(<ContestStatCards ratingHistory={[singleContest]} />);

    expect(container.querySelector('[data-metric="rated-contests"]'))
      .toHaveAttribute('aria-label', 'Rated contests: 1 contests');
    expect(container.querySelector('[data-metric="avg-rating-change"]'))
      .toHaveAttribute('aria-label', 'Average rating change: 500 rating per contest');
    expect(container.querySelector('[data-metric="win-rate"]'))
      .toHaveAttribute('aria-label', 'Rating-gain rate: 100.0 %');
    expect(container.querySelector('[data-metric="win-rate"]'))
      .toHaveTextContent('1 of 1 known changes gained rating');

    rerender(<ContestStatCards ratingHistory={[{ ...singleContest, oldRating: 0 }]} />);

    expect(container.querySelector('[data-metric="avg-rating-change"]'))
      .toHaveTextContent('mean over 0 contests with a known change');
    expect(container.querySelector('[data-metric="win-rate"]'))
      .toHaveAttribute('aria-label', 'Rating-gain rate: — %');
  });
});
