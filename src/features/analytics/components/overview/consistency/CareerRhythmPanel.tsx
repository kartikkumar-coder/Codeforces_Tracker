import { CareerTimeline } from '@/shared/components/stats/CareerTimeline';
import { MetricTile } from '@/shared/components/stats/MetricTile';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import type { MetricSpec } from '@/shared/types/metrics';
import { Card } from '@/shared/components/ui';

export interface CareerRhythmPanelProps {
  readonly contestsPerYear: readonly { year: number; count: number }[];
  readonly metrics: readonly MetricSpec[];
}

const CURRENT_YEAR = new Date().getFullYear();

export function CareerRhythmPanel({ contestsPerYear, metrics }: CareerRhythmPanelProps) {
  const contestYears = contestsPerYear.map((entry) => entry.year);
  const startYear = contestYears.length > 0 ? Math.min(...contestYears) : CURRENT_YEAR;
  const contestsPerYearMetric = metrics.find((metric) => metric.id === 'contests-per-year');

  return (
    <section className="space-y-4">
      <SectionHeading
        id="consistency-career-rhythm"
        title="Contests per year"
        description="How many rated contests each year of the account held."
      />

      <Card variant="bordered" padding="lg">
        <CareerTimeline
          startYear={startYear}
          endYear={CURRENT_YEAR}
          contestsByYear={contestsPerYear}
          label="Rated contests per year"
        />
      </Card>

      {contestsPerYearMetric ? <MetricTile spec={contestsPerYearMetric} /> : null}
    </section>
  );
}
