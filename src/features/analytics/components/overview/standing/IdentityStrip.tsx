import { MetricTile } from '@/shared/components/stats/MetricTile';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import type { MetricSpec } from '@/shared/types/metrics';
import type { CFUser } from '@/shared/types';

export interface IdentityStripProps {
  readonly user: CFUser;
  readonly metrics: readonly MetricSpec[];
  readonly title?: string;
  readonly description?: string;
}

/** The standing metrics this strip owns. Every other metric belongs to another panel. */
const STRIP_METRIC_IDS: readonly string[] = ['max-rating', 'years-active'];

/**
 * The identity strip: what the account is (peak rating, years active) plus the
 * two Codeforces-owned counters that describe reach (contribution, friends).
 * Every tile carries a value, a unit, a baseline and one visual encoding.
 */
export function IdentityStrip({ user, metrics, title, description }: IdentityStripProps) {
  const stripMetrics = metrics.filter((metric) => STRIP_METRIC_IDS.includes(metric.id));
  const contribution = user.contribution ?? 0;
  const friends = user.friendOfCount ?? 0;

  const ownedMetrics: readonly MetricSpec[] = [
    {
      id: 'contribution',
      label: 'Contribution',
      value: contribution,
      unit: 'points',
      baseline: 'Codeforces contribution score',
      encoding: 'reference',
      reference: {
        value: Math.min(Math.max(contribution, 0), 1000),
        max: 1000,
        tone: 'primary',
        label: 'Contribution, first 1,000',
      },
    },
    {
      id: 'codeforces-friends',
      label: 'Codeforces friends',
      value: friends,
      unit: 'friends',
      baseline: 'followed by on Codeforces',
      encoding: 'reference',
      reference: {
        value: Math.min(friends, 10000),
        max: 10000,
        tone: 'primary',
        label: 'Codeforces friend count, first 10,000',
      },
    },
  ];

  return (
    <section aria-labelledby="standing-career" className="space-y-4">
      <SectionHeading
        id="standing-career"
        title={title ?? 'Career and identity'}
        description={description ?? 'Where the account stands and how long it has been active.'}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stripMetrics.map((metric) => (
          <MetricTile key={metric.id} spec={metric} />
        ))}
        {ownedMetrics.map((metric) => (
          <MetricTile key={metric.id} spec={metric} />
        ))}
      </div>
    </section>
  );
}
