import { Award, Flame, Target, TrendingUp } from 'lucide-react';
import { MetricTile } from '@/shared/components/stats/MetricTile';
import type { MetricSpec } from '@/shared/types/metrics';

export interface ActivityStatCardsProps {
  readonly total: number;
  readonly activeDays: number;
  readonly currentStreak: number;
  readonly maxStreak: number;
  readonly maxDay: number;
  readonly avgPerDay: number;
}

const DAYS_IN_YEAR = 365;

export function ActivityStatCards({
  total,
  activeDays,
  currentStreak,
  maxStreak,
  maxDay,
  avgPerDay,
}: ActivityStatCardsProps) {
  const activeDayShare = Math.round((activeDays / DAYS_IN_YEAR) * 100);
  const busiestPace = Math.max(activeDays * maxDay, 1);

  const metrics: readonly MetricSpec[] = [
    {
      id: 'total-submissions',
      label: 'Submissions',
      value: total,
      unit: 'submissions',
      baseline: `${avgPerDay} per active day this year`,
      encoding: 'reference',
      reference: {
        value: total,
        max: busiestPace,
        tone: 'primary',
        label: 'Submissions, against your busiest pace on every active day',
      },
      icon: Flame,
    },
    {
      id: 'active-days',
      label: 'Active days',
      value: activeDays,
      unit: 'days',
      baseline: `${activeDayShare}% of the year`,
      encoding: 'meter',
      meter: {
        value: activeDays,
        max: DAYS_IN_YEAR,
        tone: 'success',
        label: 'Days with at least one submission',
      },
      icon: Target,
    },
    {
      id: 'current-streak',
      label: 'Current streak',
      value: currentStreak,
      unit: 'days',
      baseline: `best ${maxStreak} days`,
      encoding: 'reference',
      reference: {
        value: currentStreak,
        max: Math.max(maxStreak, 1),
        tone: 'primary',
        label: 'Current streak against your best',
      },
      icon: Flame,
    },
    {
      id: 'best-streak',
      label: 'Best streak',
      value: maxStreak,
      unit: 'days',
      baseline: 'personal best',
      encoding: 'reference',
      reference: {
        value: maxStreak,
        max: 30,
        tone: 'success',
        label: 'Best streak, against a 30-day month',
      },
      icon: Award,
    },
    {
      id: 'peak-day',
      label: 'Peak day',
      value: maxDay,
      unit: 'submissions',
      baseline: 'busiest single day this year',
      encoding: 'meter',
      meter: {
        value: maxDay,
        max: Math.max(maxDay, avgPerDay, 1),
        tone: 'warning',
        label: 'Busiest day, against your average day',
        reference: { value: avgPerDay, label: 'your average day' },
      },
      icon: TrendingUp,
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {metrics.map((metric, index) => (
        <MetricTile key={metric.id} spec={metric} index={index} />
      ))}
    </div>
  );
}
