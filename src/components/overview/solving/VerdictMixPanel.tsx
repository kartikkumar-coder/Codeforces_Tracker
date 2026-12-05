import { DonutChart } from '@/components/charts/DonutChart';
import { SectionHeading } from '@/components/stats/SectionHeading';
import { Card } from '@/components/ui/Card';
import { getVerdictColor, verdictLabel } from '@/lib/palette';

export interface VerdictMixPanelProps {
  readonly verdicts: readonly { verdict: string; count: number }[];
}

export function VerdictMixPanel({ verdicts }: VerdictMixPanelProps) {
  const slices = verdicts.map((entry) => ({
    name: verdictLabel(entry.verdict),
    value: entry.count,
    color: getVerdictColor(entry.verdict),
  }));

  return (
    <section>
      <SectionHeading
        id="solving-verdicts"
        title="Verdict mix"
        description="How every submission ended."
      />

      <Card variant="bordered" padding="lg" className="mt-6">
        <DonutChart
          chartId="solving-verdicts"
          title="Submission verdicts"
          description="How each submission ended."
          data={slices}
          centerLabel="Submissions"
          height={300}
        />
      </Card>
    </section>
  );
}
