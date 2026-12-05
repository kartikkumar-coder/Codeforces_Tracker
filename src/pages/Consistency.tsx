import { useMemo } from 'react';
import { ActivityHeatmapPanel } from '@/components/overview/consistency/ActivityHeatmapPanel';
import { CareerRhythmPanel } from '@/components/overview/consistency/CareerRhythmPanel';
import { MonthlyActivityPanel } from '@/components/overview/consistency/MonthlyActivityPanel';
import { RecencyPanel } from '@/components/overview/consistency/RecencyPanel';
import { StreakPanel } from '@/components/overview/consistency/StreakPanel';
import { buildConsistencyMetrics } from '@/components/overview/overviewMetrics';
import { computeRatingInsights } from '@/components/overview/ratingInsights';
import { SectionHeading } from '@/components/stats/SectionHeading';
import { Button } from '@/components/ui';
import { requestNavigation } from '@/lib/navigation';
import { computeContestDeltas } from '@/lib/ratingDeltas';
import type { CFRatingChange, CFProblemStats, CFSubmission } from '@/types';

export interface ConsistencyProps {
  readonly stats: CFProblemStats;
  readonly submissions: readonly CFSubmission[];
  readonly ratingHistory: readonly CFRatingChange[];
}

export function Consistency({ stats, submissions, ratingHistory }: ConsistencyProps) {
  const consistency = useMemo(
    () =>
      buildConsistencyMetrics({
        stats,
        submissions,
        deltas: computeContestDeltas(ratingHistory),
        insights: computeRatingInsights(ratingHistory),
      }),
    [stats, submissions, ratingHistory]
  );

  return (
    <div className="relative z-10 space-y-8">
      <StreakPanel metrics={consistency.metrics} activeDays={consistency.activeDays} />
      <RecencyPanel metrics={consistency.metrics} lastActivity={consistency.lastActivity} />
      <MonthlyActivityPanel monthly={consistency.monthly} />
      <CareerRhythmPanel
        contestsPerYear={consistency.contestsPerYear}
        metrics={consistency.metrics}
      />
      <ActivityHeatmapPanel heatmapData={stats.heatmapData ?? {}} />

      <section>
        <SectionHeading
          id="consistency-deep-dive"
          title="Activity lab"
          description="The full submission history, broken down by month, hour and verdict."
        />
        <div className="mt-4">
          <Button variant="outline" onClick={() => requestNavigation('heatmap')}>
            Open the activity lab
          </Button>
        </div>
      </section>
    </div>
  );
}
