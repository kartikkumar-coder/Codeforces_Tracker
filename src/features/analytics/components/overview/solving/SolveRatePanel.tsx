import { MetricTile } from '@/shared/components/stats/MetricTile';
import { ProportionMeter } from '@/shared/components/stats/ProportionMeter';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import type { MetricSpec, MetricTone } from '@/shared/types/metrics';

export interface SolveRatePanelProps {
  readonly metrics: readonly MetricSpec[];
}

function findMetric(metrics: readonly MetricSpec[], id: string): MetricSpec | undefined {
  return metrics.find((metric) => metric.id === id);
}

function rateTone(rate: number): MetricTone {
  if (rate >= 50) return 'success';
  if (rate >= 30) return 'warning';
  return 'destructive';
}

export function SolveRatePanel({ metrics }: SolveRatePanelProps) {
  const solved = findMetric(metrics, 'problems-solved');
  const attempted = findMetric(metrics, 'problems-attempted');
  const solveRate = findMetric(metrics, 'solve-rate');

  const solvedValue = solved?.value ?? 0;
  const attemptedValue = attempted?.value ?? 0;
  const rate = solveRate?.value ?? 0;

  return (
    <section>
      <SectionHeading
        id="solving-solve-rate"
        title="Solve rate"
        description="How much of what was attempted actually got solved."
      />

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {solved ? <MetricTile spec={solved} index={0} /> : null}
        {attempted ? <MetricTile spec={attempted} index={1} /> : null}
        {solveRate ? <MetricTile spec={solveRate} index={2} /> : null}
      </div>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <ProportionMeter
          value={solvedValue}
          max={attemptedValue === 0 ? 1 : attemptedValue}
          tone="success"
          label="Solved of attempted problems"
          valueLabel={`${solvedValue} of ${attemptedValue}`}
        />
        <ProportionMeter
          value={rate}
          max={100}
          tone={rateTone(rate)}
          label="Solve rate"
          valueLabel={`${rate.toFixed(1)}%`}
          reference={{ value: 50, label: '50%' }}
        />
      </div>
    </section>
  );
}
