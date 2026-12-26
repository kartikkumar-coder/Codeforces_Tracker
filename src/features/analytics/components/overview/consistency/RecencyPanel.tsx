import { MetricTile } from '@/shared/components/stats/MetricTile';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import type { MetricSpec } from '@/shared/types/metrics';
import { Card } from '@/shared/components/ui';
import { formatTimeAgo } from '@/shared/types';

export interface RecencyPanelProps {
  readonly metrics: readonly MetricSpec[];
  readonly lastActivity: number | null;
}

const RECENCY_METRIC_IDS = ['last-submission', 'active-days-90', 'total-submissions'];

export function RecencyPanel({ metrics, lastActivity }: RecencyPanelProps) {
  const recencyMetrics = metrics.filter((metric) => RECENCY_METRIC_IDS.includes(metric.id));
  const lastSubmission =
    lastActivity !== null && Number.isFinite(lastActivity) && lastActivity > 0
      ? formatTimeAgo(lastActivity)
      : null;

  return (
    <section className="space-y-4">
      <SectionHeading
        id="consistency-recency"
        title="How recently"
        description="When the work actually happened."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {recencyMetrics.map((metric) => (
          <MetricTile key={metric.id} spec={metric} />
        ))}
      </div>

      {lastSubmission !== null ? (
        <Card variant="bordered" padding="lg">
          <p className="text-sm text-[rgb(var(--foreground))]">Last submission {lastSubmission}</p>
        </Card>
      ) : null}
    </section>
  );
}
