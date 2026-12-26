import { MetricTile } from '@/shared/components/stats/MetricTile';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import type { MetricSpec } from '@/shared/types/metrics';

export interface RatingInsightsGridProps {
  readonly metrics: readonly MetricSpec[];
  readonly title?: string;
  readonly description?: string;
}

/** The standing metrics that belong in the rating insights grid. */
const RATING_INSIGHT_METRIC_IDS = new Set<string>([
  'rated-contests',
  'avg-rating-change',
  'best-single-gain',
  'worst-single-drop',
  'rating-volatility',
  'win-rate',
]);

export function RatingInsightsGrid({ metrics, title, description }: RatingInsightsGridProps) {
  const insights = metrics.filter((metric) => RATING_INSIGHT_METRIC_IDS.has(metric.id));

  if (insights.length === 0) return null;

  return (
    <section aria-labelledby="standing-rating-insights" className="space-y-6">
      <SectionHeading
        id="standing-rating-insights"
        title={title ?? 'Rating insights'}
        description={description ?? 'How each rated contest moved the rating.'}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {insights.map((metric) => (
          <div key={metric.id}>
            <MetricTile spec={metric} />
          </div>
        ))}
      </div>
    </section>
  );
}
