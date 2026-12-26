import { HorizontalBarChart } from '@/shared/components/charts/HorizontalBarChart';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Card } from '@/shared/components/ui';

export interface MonthlyActivityPanelProps {
  readonly monthly: readonly { label: string; value: number }[];
}

export function MonthlyActivityPanel({ monthly }: MonthlyActivityPanelProps) {
  const data = monthly.map((entry) => ({ label: entry.label, value: entry.value }));

  return (
    <section className="space-y-4">
      <SectionHeading
        id="consistency-monthly"
        title="Submissions per month"
        description="The trailing twelve calendar months."
      />

      <Card variant="bordered" padding="lg">
        <HorizontalBarChart
          chartId="consistency-monthly"
          title="Submissions per month"
          description="Submissions in each of the trailing twelve months."
          data={data}
          valueLabel="Submissions"
          orientation="vertical"
          order="input"
          showPeak
          height={280}
        />
      </Card>
    </section>
  );
}
