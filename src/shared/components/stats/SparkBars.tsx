import { formatAxisNumber } from '@/shared/components/charts/chartScales';
import type { MetricTone } from '@/shared/types/metrics';

export interface SparkBarsProps {
  readonly points: readonly number[];
  readonly tone: MetricTone;
  readonly label: string;
  readonly baseline?: number;
  readonly height?: number;
}

const toneFills: Record<MetricTone, string> = {
  primary: 'rgb(var(--primary))',
  success: 'rgb(var(--success))',
  warning: 'rgb(var(--warning))',
  destructive: 'rgb(var(--destructive))',
  neutral: 'rgb(var(--muted-foreground))',
};

/** Chart-space units, not pixels: the svg scales them to the rendered width. */
const SLOT_WIDTH = 10;
const BAR_RATIO = 0.68;
const DEFAULT_HEIGHT = 40;
/** Past this many columns the bars fall below a pixel and smear into a solid block. */
const MAX_BARS = 60;

function downsample(values: readonly number[], maxBars: number): number[] {
  if (values.length <= maxBars) return [...values];
  const bucketSize = values.length / maxBars;
  const result: number[] = [];
  for (let index = 0; index < maxBars; index += 1) {
    const start = Math.floor(index * bucketSize);
    const end = Math.max(start + 1, Math.min(Math.floor((index + 1) * bucketSize), values.length));
    let sum = 0;
    for (let cursor = start; cursor < end; cursor += 1) {
      sum += values[cursor];
    }
    result.push(sum / (end - start));
  }
  return result;
}

/**
 * A bar sparkline: one bar per point, growing up from the baseline. Values below
 * the baseline are drawn as well, so a drop never reads as "no data".
 */
export function SparkBars({ points, tone, label, baseline = 0, height = DEFAULT_HEIGHT }: SparkBarsProps) {
  const source = points.map((point) => (Number.isFinite(point) ? point : 0));
  const values = downsample(source, MAX_BARS);
  const base = Number.isFinite(baseline) ? baseline : 0;

  if (source.length === 0) {
    return (
      <div data-spark={label} className="w-full">
        <div
          className="flex items-center justify-center rounded-lg border border-dashed border-[rgb(var(--card-border))] text-xs text-[rgb(var(--muted-foreground))]"
          style={{ height }}
        >
          No activity to chart yet.
        </div>
      </div>
    );
  }

  let maxAbove = 0;
  let minBelow = 0;
  let min = source[0];
  let max = source[0];
  for (const value of source) {
    maxAbove = Math.max(maxAbove, value - base);
    minBelow = Math.max(minBelow, base - value);
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  const span = maxAbove + minBelow;
  const baselineY = span > 0 ? (maxAbove / span) * height : height;
  const viewWidth = values.length * SLOT_WIDTH;
  const barWidth = SLOT_WIDTH * BAR_RATIO;
  const yFor = (value: number) => (span > 0 ? baselineY - ((value - base) / span) * height : baselineY);

  const summary = `${label}: ${source.length} points, first ${formatAxisNumber(source[0])}, last ${formatAxisNumber(
    source[source.length - 1]
  )}, min ${formatAxisNumber(min)}, max ${formatAxisNumber(max)}`;

  return (
    <div data-spark={label} className="w-full">
      <svg
        role="img"
        aria-label={summary}
        className="block w-full"
        height={height}
        viewBox={`0 0 ${viewWidth} ${height}`}
        preserveAspectRatio="none"
      >
        <line
          x1={0}
          y1={baselineY}
          x2={viewWidth}
          y2={baselineY}
          stroke="rgb(var(--chart-grid))"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {values.map((value, index) => {
          const valueY = yFor(value);
          const top = Math.min(valueY, baselineY);
          return (
            <rect
              key={index}
              x={index * SLOT_WIDTH + (SLOT_WIDTH - barWidth) / 2}
              y={top}
              width={barWidth}
              height={Math.abs(valueY - baselineY)}
              fill={toneFills[tone]}
            />
          );
        })}
      </svg>
    </div>
  );
}
