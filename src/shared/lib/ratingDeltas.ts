import type { CFRatingChange } from '@/shared/types';

/** Where a contest's rating change came from. */
export type DeltaSource = 'official' | 'derived' | 'unknown';

export interface ContestDelta {
  readonly contestId: number;
  readonly contestName: string;
  readonly oldRating: number;
  readonly newRating: number;
  readonly change: number;
  readonly source: DeltaSource;
  readonly timestamp: number;
}

/**
 * One delta per rating-history entry, in history order.
 *
 * The Codeforces API's own `oldRating` is authoritative, so it wins whenever it
 * is usable and the entry is contiguous with the previous one. A gap in the
 * history (a skipped or unrated contest) is bridged by the difference against
 * the previous entry's rating. Anything else stays unknown instead of being
 * guessed.
 */
export function computeContestDeltas(history: readonly CFRatingChange[]): readonly ContestDelta[] {
  return history.map((entry, index) => {
    const previous = index > 0 ? history[index - 1] : undefined;
    const oldRating = Number.isFinite(entry.oldRating) ? entry.oldRating : 0;
    const newRating = Number.isFinite(entry.newRating) ? entry.newRating : 0;
    const ratingsAreFinite = Number.isFinite(entry.oldRating) && Number.isFinite(entry.newRating);

    let source: DeltaSource = 'unknown';
    let change = 0;

    if (ratingsAreFinite) {
      if (oldRating > 0 && (previous === undefined || oldRating === previous.newRating)) {
        source = 'official';
        change = newRating - oldRating;
      } else if (previous !== undefined && Number.isFinite(previous.newRating)) {
        source = 'derived';
        change = newRating - previous.newRating;
      }
    }

    return {
      contestId: entry.contestId,
      contestName: entry.contestName,
      oldRating,
      newRating,
      change,
      source,
      timestamp: entry.ratingUpdateTimeSeconds,
    };
  });
}
