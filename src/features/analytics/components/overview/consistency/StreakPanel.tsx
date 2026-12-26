import { MetricTile } from '@/shared/components/stats/MetricTile';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { StreakStrip } from '@/shared/components/stats/StreakStrip';
import type { MetricSpec } from '@/shared/types/metrics';
import { Card } from '@/shared/components/ui';

export interface StreakPanelProps {
  readonly metrics: readonly MetricSpec[];
  readonly activeDays: readonly { date: string; count: number }[];
}

const STREAK_METRIC_IDS = ['current-streak', 'best-streak'];

export function StreakPanel({ metrics, activeDays }: StreakPanelProps) {
  const streakMetrics = metrics.filter((metric) => STREAK_METRIC_IDS.includes(metric.id));

  return (
    <section className="space-y-4">
      <SectionHeading
        id="consistency-streaks"
        title="Streaks"
        description="Consecutive days with at least one submission, measured in your local time zone."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {streakMetrics.map((metric) => (
          <MetricTile key={metric.id} spec={metric} />
        ))}
      </div>

      <Card variant="bordered" padding="lg">
        <div className="space-y-3">
          <StreakStrip
            days={activeDays.slice(-28)}
            windowDays={28}
            label="Submissions in the last 28 days"
          />
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            Last 28 days. A filled square is a day with at least one submission.
          </p>
        </div>
      </Card>
    </section>
  );
}
