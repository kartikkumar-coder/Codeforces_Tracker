import { Calendar, Flag, Trophy, TrendingDown, TrendingUp } from 'lucide-react';
import { MetricTile } from '@/components/stats/MetricTile';
import type { MetricSpec } from '@/components/stats/types';
import type { CFRatingChange } from '@/types';

export interface ContestStatCardsProps {
  readonly ratingHistory: readonly CFRatingChange[];
}

function deltaTone(value: number): 'positive' | 'negative' | 'neutral' {
  if (value > 0) return 'positive';
  if (value < 0) return 'negative';
  return 'neutral';
}

function buildContestMetrics(ratingHistory: readonly CFRatingChange[]): readonly MetricSpec[] {
  const ratingChanges = ratingHistory
    .slice(1)
    .map((entry, index) => entry.newRating - ratingHistory[index].newRating);
  const changeCount = ratingChanges.length;
  const avgRatingChange =
    changeCount > 0 ? ratingChanges.reduce((total, change) => total + change, 0) / changeCount : 0;
  const bestGain = changeCount > 0 ? Math.max(...ratingChanges) : 0;
  const worstDrop = changeCount > 0 ? Math.min(...ratingChanges) : 0;
  const contestsWithGain = ratingChanges.filter((change) => change > 0).length;
  const winRate = changeCount > 0 ? (contestsWithGain / changeCount) * 100 : 0;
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
      baseline: `mean over ${changeCount.toLocaleString()} rated contests`,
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
      label: 'Win rate',
      value: winRate,
      unit: '%',
      baseline: `${contestsWithGain} of ${changeCount} contests gained rating`,
      encoding: 'meter',
      meter: {
        value: winRate,
        max: 100,
        tone: 'primary',
        label: 'Contests with a rating gain',
        reference: { value: 50, label: '50%' },
      },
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
