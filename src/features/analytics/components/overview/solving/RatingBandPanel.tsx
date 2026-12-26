import { RatingDistributionChart } from '@/shared/components/charts/RatingDistributionChart';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Card } from '@/shared/components/ui/Card';

export interface RatingBandPanelProps {
  readonly data: Record<number, number>;
}

export function RatingBandPanel({ data }: RatingBandPanelProps) {
  return (
    <section>
      <SectionHeading
        id="solving-rating-bands"
        title="Solved problems by rating"
        description="How the solved set is distributed across problem difficulty."
      />

      <Card variant="bordered" padding="lg" className="mt-6">
        <RatingDistributionChart
          chartId="solving-rating-bands"
          title="Solved problems by rating"
          description="How many solved problems fall in each problem rating band."
          data={data}
          height={300}
        />
      </Card>
    </section>
  );
}
