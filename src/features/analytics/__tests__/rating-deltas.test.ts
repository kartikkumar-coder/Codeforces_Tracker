import { describe, expect, it } from 'vitest';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import { ratingHistoryToPoints } from '@/shared/components/charts/ratingChartModel';
import type { CFRatingChange } from '@/shared/types';

function entry(contestId: number, oldRating: number, newRating: number): CFRatingChange {
  return {
    contestId,
    contestName: `Contest ${contestId}`,
    handle: 'tourist',
    rank: 100,
    ratingUpdateTimeSeconds: 1_600_000_000 + contestId * 86_400,
    oldRating,
    newRating,
  };
}

describe('computeContestDeltas', () => {
  it('uses the official old rating for the first contest', () => {
    const deltas = computeContestDeltas([entry(1, 1400, 1500)]);

    expect(deltas[0].source).toBe('official');
    expect(deltas[0].change).toBe(100);
  });

  it('derives the change of the contest after an unrated first contest', () => {
    const deltas = computeContestDeltas([entry(1, 0, 1500), entry(2, 1400, 1600)]);

    expect(deltas[0].source).toBe('unknown');
    expect(deltas[0].change).toBe(0);
    expect(deltas[1].source).toBe('derived');
    expect(deltas[1].change).toBe(100);
  });

  it('marks a non-contiguous history entry as derived', () => {
    const deltas = computeContestDeltas([entry(1, 1400, 1500), entry(2, 1600, 1700)]);

    expect(deltas[1].source).toBe('derived');
    expect(deltas[1].change).toBe(200);
  });

  it('returns an empty array for an empty history', () => {
    expect(computeContestDeltas([])).toEqual([]);
  });

  it('returns an unknown delta without change for a non-finite rating', () => {
    const deltas = computeContestDeltas([
      entry(1, 1400, Number.NaN),
      entry(2, Number.POSITIVE_INFINITY, 1600),
    ]);

    expect(deltas[0].source).toBe('unknown');
    expect(deltas[0].change).toBe(0);
    expect(deltas[0].newRating).toBe(0);
    expect(deltas[1].source).toBe('unknown');
    expect(deltas[1].change).toBe(0);
    expect(deltas[1].oldRating).toBe(0);
  });

  it('returns one delta per history entry', () => {
    const history = [entry(1, 1400, 1500), entry(2, 1500, 1600), entry(3, 1550, 1590)];

    expect(computeContestDeltas(history)).toHaveLength(history.length);
  });

  it('uses the official old rating when it matches the previous rating', () => {
    const deltas = computeContestDeltas([entry(1, 1400, 1500), entry(2, 1500, 1600)]);

    expect(deltas[1].source).toBe('official');
    expect(deltas[1].change).toBe(100);
  });

  it('keeps the official change on a single point chart and leaves unknown change blank', () => {
    expect(ratingHistoryToPoints([entry(1, 1000, 1500)])[0].change).toBe(500);
    expect(ratingHistoryToPoints([entry(1, 0, 1500)])[0].change).toBe(0);
  });
});
