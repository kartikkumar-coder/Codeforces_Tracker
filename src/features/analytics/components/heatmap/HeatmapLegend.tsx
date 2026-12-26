import { cn } from '@/shared/lib/utils';
import { heatmapBucketRanges } from '@/shared/components/charts/chartScales';
import { heatFill } from '@/features/analytics/components/heatmap/heatScales';

export interface HeatmapLegendProps {
  max: number;
  className?: string;
}

export function HeatmapLegend({ max, className }: HeatmapLegendProps) {
  const ranges = heatmapBucketRanges(max);
  const hasSubmissions = Number.isFinite(max) && max > 0;

  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[rgb(var(--muted-foreground))]',
        className
      )}
    >
      {hasSubmissions ? (
        <>
          <span className="whitespace-nowrap">Less</span>
          <div className="flex items-end gap-1">
            <div className="flex flex-col items-center gap-0.5">
              <span className="h-4 w-4 rounded" style={{ background: heatFill(0) }} aria-hidden="true" />
              <span className="font-mono text-[9px] tabular-nums">0</span>
            </div>
            {ranges.map((range, index) => (
              <div key={range.min} className="flex flex-col items-center gap-0.5">
                <span
                  className="h-4 w-4 rounded"
                  style={{ background: heatFill(index + 1) }}
                  title={`${range.min}-${range.max} submissions per day`}
                />
                <span className="font-mono text-[9px] tabular-nums">{range.max}</span>
              </div>
            ))}
          </div>
          <span className="whitespace-nowrap">More</span>
          <span className="whitespace-nowrap font-mono tabular-nums">max {max}/day</span>
        </>
      ) : (
        <span className="whitespace-nowrap">No submissions this year</span>
      )}
    </div>
  );
}
