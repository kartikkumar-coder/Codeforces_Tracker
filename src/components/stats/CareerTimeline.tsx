export interface CareerTimelineProps {
  startYear: number;
  endYear: number;
  contestsByYear: readonly { year: number; count: number }[];
  /** Overrides the generated accessible name. */
  label?: string;
}

interface YearEntry {
  year: number;
  count: number;
}

/** Plot geometry in viewBox units; the svg is rendered at h-20, so one unit is two pixels. */
const PLOT_WIDTH = 100;
const PLOT_HEIGHT = 40;
/** A year without contests still gets a visible two pixel stub on the baseline. */
const STUB_HEIGHT = 1;
const BASELINE_HEIGHT = 0.5;

function collectYears(
  startYear: number,
  endYear: number,
  contestsByYear: CareerTimelineProps['contestsByYear']
): YearEntry[] {
  const totals = new Map<number, number>();
  for (const entry of contestsByYear) {
    totals.set(entry.year, (totals.get(entry.year) ?? 0) + Math.max(0, entry.count));
  }

  const years: YearEntry[] = [];
  for (let year = startYear; year <= endYear; year += 1) {
    years.push({ year, count: totals.get(year) ?? 0 });
  }
  return years;
}

export function CareerTimeline({ startYear, endYear, contestsByYear, label }: CareerTimelineProps) {
  const years = collectYears(startYear, endYear, contestsByYear);
  const totalCount = years.reduce((sum, entry) => sum + entry.count, 0);
  const maxCount = years.reduce((max, entry) => Math.max(max, entry.count), 0);
  const ariaLabel = `${totalCount} rated contests since ${startYear}`;

  if (totalCount === 0) {
    return (
      <div className="w-full">
        <p className="text-sm text-[rgb(var(--muted-foreground))]">No rated contests yet.</p>
      </div>
    );
  }

  const slotWidth = PLOT_WIDTH / years.length;

  return (
    <div role="img" aria-label={label ?? ariaLabel} className="w-full">
      <svg
        viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="block h-20 w-full"
      >
        <rect
          x={0}
          y={PLOT_HEIGHT - BASELINE_HEIGHT}
          width={PLOT_WIDTH}
          height={BASELINE_HEIGHT}
          fill="rgb(var(--muted-foreground))"
          opacity={0.35}
        />
        {years.map((entry, index) => {
          const x = index * slotWidth + slotWidth * 0.25;
          const width = slotWidth * 0.5;

          if (entry.count === 0) {
            return (
              <rect
                key={entry.year}
                data-timeline-year={entry.year}
                data-timeline-stub="true"
                x={x}
                y={PLOT_HEIGHT - STUB_HEIGHT}
                width={width}
                height={STUB_HEIGHT}
                fill="rgb(var(--muted-foreground))"
              />
            );
          }

          const height = (entry.count / maxCount) * PLOT_HEIGHT;
          return (
            <rect
              key={entry.year}
              data-timeline-year={entry.year}
              x={x}
              y={PLOT_HEIGHT - height}
              width={width}
              height={height}
              fill="rgb(var(--chart-series-1))"
            />
          );
        })}
      </svg>
      <div className="mt-1 flex">
        {years.map((entry) => (
          <span
            key={entry.year}
            className="min-w-0 flex-1 text-center text-xs text-[rgb(var(--muted-foreground))]"
          >
            {entry.year}
          </span>
        ))}
      </div>
    </div>
  );
}
