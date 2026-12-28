import { useMemo } from 'react';
import { buildSolvingMetrics } from '@/features/analytics/model/overviewMetrics';
import { LanguageSuccessPanel } from '@/features/analytics/components/overview/solving/LanguageSuccessPanel';
import { RatingBandPanel } from '@/features/analytics/components/overview/solving/RatingBandPanel';
import { SolveRatePanel } from '@/features/analytics/components/overview/solving/SolveRatePanel';
import { TagStrengthPanel } from '@/features/analytics/components/overview/solving/TagStrengthPanel';
import { VerdictMixPanel } from '@/features/analytics/components/overview/solving/VerdictMixPanel';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Button } from '@/shared/components/ui/Button';
import { requestNavigation } from '@/app/navigation';
import type { CFProblemStats, CFSubmission } from '@/shared/types';

export interface SolvingProps {
  readonly stats: CFProblemStats;
  readonly submissions: readonly CFSubmission[];
}

export function Solving({ stats, submissions }: SolvingProps) {
  const solving = useMemo(() => buildSolvingMetrics({ stats, submissions }), [stats, submissions]);
  const solveRatePercent = solving.metrics.find((metric) => metric.id === 'solve-rate')?.value ?? 0;

  if (stats.attemptedCount === 0) {
    return <p role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">
      No attempted problems in the loaded submission history yet.
    </p>;
  }

  return (
    <div className="relative z-10 space-y-8">
      <SolveRatePanel metrics={solving.metrics} />
      <RatingBandPanel data={solving.ratingBands} />
      <TagStrengthPanel tags={solving.tags} overallSolveRate={solveRatePercent} />
      <LanguageSuccessPanel languages={solving.languages} />
      <VerdictMixPanel verdicts={solving.verdicts} />

      <section>
        <SectionHeading
          id="solving-deep-dive"
          title="Problem explorer"
          description="Filter loaded attempted problems by tag, rating and latest verdict."
        />
        <div className="mt-4">
          <Button variant="outline" onClick={() => requestNavigation('problems')}>
            Open the problem explorer
          </Button>
        </div>
      </section>
    </div>
  );
}
