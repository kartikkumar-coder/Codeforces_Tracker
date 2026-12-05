/**
 * The numeric truth for every chart: axis domains, zero-safe percentages and
 * delta formatting. Every exported function is total - it returns a defined value
 * for degenerate input (empty, all-zero, all-equal) instead of NaN or Infinity.
 */

export interface ChartDomain {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly ticks: readonly number[];
}

export interface HeatBucketRange {
  readonly min: number;
  readonly max: number;
}

export interface DeltaFormatting {
  readonly text: string;
  readonly tone: 'positive' | 'negative' | 'neutral';
  readonly glyph: string;
  readonly color: string;
}

const NICE_STEPS: readonly number[] = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

const RATING_STEPS: readonly number[] = [10, 20, 25, 50, 100, 200, 250, 500, 1000];

function finiteValues(values: readonly number[]): number[] {
  return values.filter((value) => Number.isFinite(value));
}

function pickStep(span: number, maxIntervals: number, candidates: readonly number[]): number {
  const safeSpan = Number.isFinite(span) && span > 0 ? span : 1;
  const ideal = safeSpan / Math.max(1, maxIntervals);
  const match = candidates.find((candidate) => candidate >= ideal);
  return match ?? candidates[candidates.length - 1] ?? 1;
}

function buildTicks(min: number, max: number, step: number): number[] {
  if (step <= 0 || max <= min) return [min];
  const ticks: number[] = [];
  const count = Math.round((max - min) / step);
  for (let index = 0; index <= count; index += 1) {
    ticks.push(min + index * step);
  }
  return ticks;
}

function snapDomain(lower: number, upper: number, step: number): ChartDomain {
  const snappedMin = Math.max(0, Math.floor(lower / step) * step);
  const snappedMax = Math.max(snappedMin + step, Math.ceil(upper / step) * step);
  return {
    min: snappedMin,
    max: snappedMax,
    step,
    ticks: buildTicks(snappedMin, snappedMax, step),
  };
}

/**
 * A rating axis that always starts at or above zero, never collapses, and lands
 * its ticks on human numbers. An all-equal series is widened so the chart still
 * has a readable range instead of a zero-height plot.
 */
export function niceRatingDomain(values: readonly number[]): ChartDomain {
  const data = finiteValues(values);
  if (data.length === 0) {
    return { min: 0, max: 200, step: 50, ticks: [0, 50, 100, 150, 200] };
  }

  const min = Math.min(...data);
  const max = Math.max(...data);

  if (min === max) {
    const lower = Math.max(0, min - 100);
    const upper = max + 100;
    const step = pickStep(upper - lower, 6, RATING_STEPS);
    return snapDomain(lower, upper, step);
  }

  const padding = (max - min) * 0.15;
  const lower = Math.max(0, min - padding);
  const upper = max + padding;
  const step = pickStep(upper - lower, 6, RATING_STEPS);
  return snapDomain(lower, upper, step);
}

/**
 * A count axis that always starts at zero (bars encode magnitude from the
 * baseline) and lands on whole numbers.
 */
export function niceCountDomain(values: readonly number[]): ChartDomain {
  const data = finiteValues(values);
  const max = data.length > 0 ? Math.max(...data) : 0;
  const step = pickStep(max, 5, NICE_STEPS);
  const upper = max <= 0 ? step : Math.ceil(max / step) * step;
  return { min: 0, max: upper, step, ticks: buildTicks(0, upper, step) };
}

/** A percentage that is never NaN: a zero (or negative) total yields 0. */
export function safePercent(value: number, total: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) return 0;
  return (value / total) * 100;
}

/** A percentage string that is never NaN. */
export function formatPercent(value: number, total: number, decimals = 1): string {
  return `${safePercent(value, total).toFixed(decimals)}%`;
}

/** A ratio that is never NaN or Infinity. */
export function safeRatio(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return 0;
  return numerator / denominator;
}

/** A signed delta with a glyph and a colour, so the value is never colour-only. */
export function formatDelta(value: number): DeltaFormatting {
  if (!Number.isFinite(value) || value === 0) {
    return { text: '0', tone: 'neutral', glyph: '', color: 'rgb(var(--muted-foreground))' };
  }
  if (value > 0) {
    return { text: `+${Math.round(value)}`, tone: 'positive', glyph: '▲', color: 'rgb(var(--success))' };
  }
  return { text: `−${Math.abs(Math.round(value))}`, tone: 'negative', glyph: '▼', color: 'rgb(var(--destructive))' };
}

/** Axis tick text: thousands separated. */
export function formatAxisNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('en-US');
}

/** A short label for a dense axis; the full label stays available in the tooltip. */
export function truncateLabel(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1))}…`;
}

/**
 * The four non-empty heatmap buckets for a given maximum, as integer count
 * boundaries. The cells and the legend share these ranges, so the legend always
 * describes what is actually drawn.
 */
export function heatmapBucketRanges(max: number): readonly HeatBucketRange[] {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 0;
  if (safeMax <= 0) {
    return [
      { min: 1, max: 1 },
      { min: 2, max: 2 },
      { min: 3, max: 3 },
      { min: 4, max: 4 },
    ];
  }
  const first = Math.max(1, Math.floor(safeMax * 0.2));
  const second = Math.max(first + 1, Math.floor(safeMax * 0.4));
  const third = Math.max(second + 1, Math.floor(safeMax * 0.7));
  return [
    { min: 1, max: first },
    { min: first + 1, max: second },
    { min: second + 1, max: third },
    { min: third + 1, max: safeMax },
  ];
}

/** Which heatmap bucket a count falls into (0 = empty). */
export function heatmapBucket(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(count) || count <= 0) return 0;
  const ranges = heatmapBucketRanges(max);
  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index];
    if (range !== undefined && count <= range.max) return (index + 1) as 1 | 2 | 3 | 4;
  }
  return 4;
}
