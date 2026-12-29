import { useMemo } from 'react';
import { ActivityHeatmapPanel } from '@/features/analytics/components/overview/consistency/ActivityHeatmapPanel';
import { CareerRhythmPanel } from '@/features/analytics/components/overview/consistency/CareerRhythmPanel';
import { MonthlyActivityPanel } from '@/features/analytics/components/overview/consistency/MonthlyActivityPanel';
import { RecencyPanel } from '@/features/analytics/components/overview/consistency/RecencyPanel';
import { StreakPanel } from '@/features/analytics/components/overview/consistency/StreakPanel';
import { buildConsistencyMetrics } from '@/features/analytics/model/overviewMetrics';
import { computeRatingInsights } from '@/features/analytics/model/ratingInsights';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Button } from '@/shared/components/ui';
import { requestNavigation } from '@/app/navigation';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import type { CFRatingChange, CFProblemStats, CFSubmission } from '@/shared/types';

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
          description="Loaded submissions, broken down by month, hour and verdict."
        />
        <div className="mt-4">
          <Button variant="outline" onClick={() => requestNavigation('heatmap')}>
            Open the activity lab
          </Button>
          <a href="/practice#weekly-dashboard"
            onClick={event => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              requestNavigation('practice');
              window.history.replaceState(window.history.state, '', '/practice#weekly-dashboard');
            }}
            className="ml-3 font-medium text-[rgb(var(--primary))] underline underline-offset-4">
            Reflect on this week in Practice
          </a>
        </div>
      </section>
    </div>
  );
}
