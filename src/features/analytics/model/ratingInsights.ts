import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import type { CFRatingChange } from '@/shared/types';

export interface RatingInsights {
  readonly avgRatingChange: number;
  readonly bestGain: number;
  readonly worstDrop: number;
  readonly volatility: number;
  readonly winRate: number;
  readonly contestsWithGain: number;
  readonly changeCount: number;
  readonly daysActive: number;
  readonly yearsActive: number;
  readonly totalContests: number;
  readonly officialDeltaCount: number;
  readonly bestGainContest: string;
  readonly worstDropContest: string;
  readonly peakRating: number;
}

export function computeRatingInsights(ratingHistory: readonly CFRatingChange[]): RatingInsights {
  const deltas = computeContestDeltas(ratingHistory);
  const usable = deltas.filter((delta) => delta.source !== 'unknown');
  const changes = usable.map((delta) => delta.change);
  const changeCount = changes.length;

  const avgRatingChange =
    changeCount > 0 ? changes.reduce((total, change) => total + change, 0) / changeCount : 0;
  const bestGain =
    changeCount > 0 ? changes.reduce((best, change) => Math.max(best, change), changes[0]) : 0;
  const worstDrop =
    changeCount > 0 ? changes.reduce((worst, change) => Math.min(worst, change), changes[0]) : 0;
  const volatility =
    changeCount > 0
      ? Math.sqrt(
          changes.reduce((total, change) => total + (change - avgRatingChange) ** 2, 0) / changeCount,
        )
      : 0;

  const contestsWithGain = changes.filter((change) => change > 0).length;
  const winRate = changeCount > 0 ? (contestsWithGain / changeCount) * 100 : 0;

  const first = ratingHistory[0]
    ? new Date(ratingHistory[0].ratingUpdateTimeSeconds * 1000)
    : null;
  const last = ratingHistory[ratingHistory.length - 1]
    ? new Date(ratingHistory[ratingHistory.length - 1].ratingUpdateTimeSeconds * 1000)
    : null;
  const daysActive =
    first && last ? Math.floor((last.getTime() - first.getTime()) / (1000 * 60 * 60 * 24)) : 0;

  const peakRating = ratingHistory.reduce(
    (peak, entry) => (Number.isFinite(entry.newRating) ? Math.max(peak, entry.newRating) : peak),
    0,
  );

  return {
    avgRatingChange,
    bestGain,
    worstDrop,
    volatility,
    winRate,
    contestsWithGain,
    changeCount,
    daysActive,
    yearsActive: daysActive / 365,
    totalContests: ratingHistory.length,
    officialDeltaCount: deltas.filter((delta) => delta.source === 'official').length,
    bestGainContest: usable.find((delta) => delta.change === bestGain)?.contestName ?? '',
    worstDropContest: usable.find((delta) => delta.change === worstDrop)?.contestName ?? '',
    peakRating,
  };
}
