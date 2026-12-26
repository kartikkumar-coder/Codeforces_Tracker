import { useMemo, useState } from 'react';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';
import { Heatmap } from '@/features/analytics/components/heatmap/Heatmap';
import { HeatmapLegend } from '@/features/analytics/components/heatmap/HeatmapLegend';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Card } from '@/shared/components/ui';

export interface ActivityHeatmapPanelProps {
  readonly heatmapData: Record<string, number>;
}

const FIRST_YEAR = 2010;
const CURRENT_YEAR = new Date().getFullYear();

export function ActivityHeatmapPanel({ heatmapData }: ActivityHeatmapPanelProps) {
  const [year, setYear] = useState(() => new Date().getFullYear());

  const years = useMemo(() => {
    const options: number[] = [];
    for (let candidate = CURRENT_YEAR; candidate >= FIRST_YEAR; candidate -= 1) {
      options.push(candidate);
    }
    return options;
  }, []);

  const maxCount = useMemo(() => {
    const prefix = String(year);
    let highest = 0;
    for (const [date, count] of Object.entries(heatmapData)) {
      if (!date.startsWith(prefix)) continue;
      if (count > highest) highest = count;
    }
    return highest;
  }, [heatmapData, year]);

  return (
    <section className="space-y-4">
      <SectionHeading
        id="consistency-heatmap"
        title="Activity"
        description="Every day with submissions, across the year."
      />

      <Card variant="bordered" padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label
            className="text-sm text-[rgb(var(--muted-foreground))]"
            htmlFor="consistency-heatmap-year"
          >
            Year
          </label>
          <select
            id="consistency-heatmap-year"
            aria-label="Select activity year"
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className="rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] px-3 py-2 text-sm text-[rgb(var(--foreground))]"
          >
            {years.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4">
          <ErrorBoundary
            fallback={
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                The activity calendar could not be drawn.
              </p>
            }
          >
            <Heatmap data={heatmapData} year={year} cellSize={11} gap={2} />
          </ErrorBoundary>
          <div className="mt-3">
            <HeatmapLegend max={maxCount} />
          </div>
        </div>
      </Card>
    </section>
  );
}
