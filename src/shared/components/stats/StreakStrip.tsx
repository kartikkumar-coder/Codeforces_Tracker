import { cn } from '@/shared/lib/utils';

export interface StreakStripProps {
  /** Days in chronological order, oldest first. */
  days: readonly { date: string; count: number }[];
  /** Exact number of cells to render. The front is padded when fewer days are supplied. */
  windowDays?: number;
  /** Overrides the generated accessible name. */
  label?: string;
}

interface StreakCell {
  key: string;
  date: string;
  count: number;
  padded: boolean;
}

/** Discrete fill steps: an empty track, then four increasingly strong tints of chart series 1. */
function fillFor(count: number): string {
  if (count <= 0) return 'rgb(var(--chart-ladder-track))';
  if (count === 1) return 'rgb(var(--chart-series-1) / 0.25)';
  if (count === 2) return 'rgb(var(--chart-series-1) / 0.45)';
  if (count === 3) return 'rgb(var(--chart-series-1) / 0.65)';
  return 'rgb(var(--chart-series-1) / 0.85)';
}

function buildCells(days: StreakStripProps['days'], size: number): StreakCell[] {
  const visible = size === 0 ? [] : days.slice(-size);
  const padding = size - visible.length;
  const padded: StreakCell[] = Array.from({ length: padding }, (_, index) => ({
    key: `padding-${index}`,
    date: '',
    count: 0,
    padded: true,
  }));
  const filled: StreakCell[] = visible.map((day, index) => ({
    key: `${day.date}-${index}`,
    date: day.date,
    count: day.count,
    padded: false,
  }));
  return [...padded, ...filled];
}

export function StreakStrip({ days, windowDays, label }: StreakStripProps) {
  const size = Math.max(0, windowDays ?? days.length);
  const cells = buildCells(days, size);
  const activeDays = cells.filter((cell) => cell.count > 0).length;
  const ariaLabel = `${activeDays} active days in the last ${size} days`;

  return (
    <div role="img" aria-label={label ?? ariaLabel} className="flex w-full items-stretch gap-0.5">
      {cells.map((cell) => (
        <span
          key={cell.key}
          data-streak-cell={cell.date}
          title={
            cell.padded
              ? 'No activity'
              : `${cell.date}: ${cell.count} ${cell.count === 1 ? 'contest' : 'contests'}`
          }
          className={cn('h-3 min-w-0 flex-1 rounded-xs', cell.padded && 'opacity-70')}
          style={{ backgroundColor: fillFor(cell.count) }}
        />
      ))}
    </div>
  );
}
