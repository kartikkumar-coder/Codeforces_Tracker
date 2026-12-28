import { Calendar, Flag, Trophy, TrendingDown, TrendingUp } from 'lucide-react';
import { computeRatingInsights } from '@/features/analytics/model/ratingInsights';
import { MetricTile } from '@/shared/components/stats/MetricTile';
import type { MetricSpec } from '@/shared/types/metrics';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import type { CFRatingChange } from '@/shared/types';

export interface ContestStatCardsProps {
  readonly ratingHistory: readonly CFRatingChange[];
}

function deltaTone(value: number): 'positive' | 'negative' | 'neutral' {
  if (value > 0) return 'positive';
  if (value < 0) return 'negative';
  return 'neutral';
}

function buildContestMetrics(ratingHistory: readonly CFRatingChange[]): readonly MetricSpec[] {
  const ratingChanges = computeContestDeltas(ratingHistory)
    .filter((delta) => delta.source !== 'unknown')
    .map((delta) => delta.change);
  const insights = computeRatingInsights(ratingHistory);
  const { changeCount, avgRatingChange, bestGain, worstDrop, contestsWithGain, winRate } = insights;
  const firstContestYear =
    ratingHistory.length > 0
      ? new Date(ratingHistory[0].ratingUpdateTimeSeconds * 1000).getUTCFullYear()
      : null;

  return [
    {
      id: 'rated-contests',
      label: 'Rated contests',
      value: ratingHistory.length,
      unit: 'contests',
      baseline: firstContestYear === null ? 'no rated contests yet' : `since ${firstContestYear}`,
      encoding: 'spark',
      spark: { points: ratingChanges, tone: 'primary', label: 'Rating change per contest', baseline: 0 },
      icon: Calendar,
    },
    {
      id: 'avg-rating-change',
      label: 'Average rating change',
      value: avgRatingChange,
      unit: 'rating per contest',
      baseline: `mean over ${changeCount.toLocaleString()} contests with a known change`,
      encoding: 'delta',
      delta: { value: avgRatingChange, tone: deltaTone(avgRatingChange) },
      icon: TrendingUp,
    },
    {
      id: 'best-single-gain',
      label: 'Best single gain',
      value: bestGain,
      unit: 'rating',
      baseline: 'best single contest',
      encoding: 'delta',
      delta: { value: bestGain, tone: deltaTone(bestGain) },
      icon: Trophy,
    },
    {
      id: 'worst-single-drop',
      label: 'Worst single drop',
      value: worstDrop,
      unit: 'rating',
      baseline: 'worst single contest',
      encoding: 'delta',
      delta: { value: worstDrop, tone: deltaTone(worstDrop) },
      icon: TrendingDown,
    },
    {
      id: 'win-rate',
      label: 'Rating-gain rate',
      value: winRate,
      unit: '%',
      baseline: `${contestsWithGain} of ${changeCount} known changes gained rating`,
      encoding: 'meter',
      format: (value) => changeCount > 0 ? value.toFixed(1) : '—',
      ...(changeCount > 0 ? { meter: {
        value: winRate,
        max: 100,
        tone: 'primary',
        label: 'Contests with a rating gain',
        reference: { value: 50, label: '50%' },
      } as const } : {}),
      icon: Flag,
    },
  ];
}

export function ContestStatCards({ ratingHistory }: ContestStatCardsProps) {
  const metrics = buildContestMetrics(ratingHistory);

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {metrics.map((metric, index) => (
        <MetricTile key={metric.id} spec={metric} index={index} />
      ))}
    </div>
  );
}
