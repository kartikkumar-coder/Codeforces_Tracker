import { useChartMotion } from '@/shared/hooks/useChartMotion';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/shared/lib/utils';
import { getSeriesColor } from '@/shared/theme/palette';
import { formatAxisNumber, niceCountDomain, truncateLabel } from '@/shared/components/charts/chartScales';
import { ChartFrame } from '@/shared/components/charts/ChartFrame';
import { ChartTooltip } from '@/shared/components/charts/ChartTooltip';

const STACK_ID = 'stack';
const COLUMN_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
const ROW_RADIUS: [number, number, number, number] = [0, 4, 4, 0];
const MUTED_COLOR = 'rgb(var(--muted-foreground))';

export interface BarDatum {
  readonly label: string;
  readonly value: number;
  readonly color?: string;
  readonly secondary?: { readonly label: string; readonly value: string };
  readonly stacked?: { readonly value: number; readonly color: string; readonly label: string };
}

export interface HorizontalBarChartProps {
  data: readonly BarDatum[];
  chartId?: string;
  title?: string;
  description?: string;
  valueLabel?: string;
  orientation?: 'horizontal' | 'vertical';
  order?: 'input' | 'value';
  className?: string;
  height?: number;
  maxBars?: number;
  showPeak?: boolean;
}

interface RenderedBar extends BarDatum {
  readonly displayLabel: string;
  readonly color: string;
  readonly stackedValue: number;
}

export function HorizontalBarChart({
  data: incomingData,
  chartId = 'bar-chart',
  title = 'Breakdown',
  description,
  valueLabel,
  orientation = 'horizontal',
  order = 'value',
  className,
  height = 280,
  maxBars,
  showPeak = false,
}: HorizontalBarChartProps) {
  const { data, animated, duration } = useChartMotion(incomingData);
  const sorted = useMemo(
    () => (order === 'input' ? [...data] : [...data].sort((a, b) => b.value - a.value)),
    [data, order]
  );

  const bars = useMemo<RenderedBar[]>(
    () =>
      sorted.slice(0, maxBars ?? sorted.length).map((datum, index) => ({
        ...datum,
        displayLabel: truncateLabel(datum.label, 14),
        color: datum.color ?? getSeriesColor(index),
        stackedValue: datum.stacked?.value ?? 0,
      })),
    [sorted, maxBars]
  );

  const hasStacked = useMemo(() => data.some((datum) => datum.stacked !== undefined), [data]);
  const hasSecondary = bars.some((bar) => bar.secondary !== undefined);

  const total = useMemo(() => sorted.reduce((sum, datum) => sum + datum.value, 0), [sorted]);
  const domain = useMemo(
    () => niceCountDomain(bars.map((bar) => bar.value + bar.stackedValue)),
    [bars]
  );
  const isTruncated = maxBars !== undefined && sorted.length > maxBars;
  const hasValues = bars.length > 0 && total > 0;
  const state = hasValues ? 'ready' : 'empty';

  const peak = useMemo(() => {
    if (!showPeak || bars.length === 0) return null;
    return bars.reduce((best, bar) => (bar.value > best.value ? bar : best), bars[0]);
  }, [bars, showPeak]);

  return (
    <ChartFrame
      chartId={chartId}
      title={title}
      description={description}
      state={state}
      height={height}
      className={cn('w-full', className)}
      emptyMessage="Nothing to rank yet."
      tableData={{
        columns: ['Category', valueLabel ?? 'Value', ...(hasSecondary ? ['Additional value'] : []), ...(hasStacked ? ['Stacked value'] : [])],
        rows: bars.map((bar) => [
          bar.label, formatAxisNumber(bar.value),
          ...(hasSecondary ? [bar.secondary ? `${bar.secondary.label}: ${bar.secondary.value}` : '—'] : []),
          ...(hasStacked ? [bar.stacked ? `${bar.stacked.label}: ${formatAxisNumber(bar.stacked.value)}` : '—'] : []),
        ]),
      }}
    >
      {({ title: accessibleTitle, description: accessibleDescription }) => (
        <div className="w-full">
          {isTruncated && (
            <p className="mb-2 text-xs text-[rgb(var(--muted-foreground))]">
              {`Top ${bars.length} of ${sorted.length}`}
            </p>
          )}
          <ResponsiveContainer width="100%" height={height}>
            {orientation === 'vertical' ? (
              <BarChart
                data={bars}
                margin={{ top: 20, right: 16, bottom: 8, left: 4 }}
                accessibilityLayer
                title={accessibleTitle}
                desc={accessibleDescription}
              >
                <CartesianGrid stroke="rgb(var(--chart-grid))" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  type="category"
                  dataKey="displayLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fontSize: 12,
                    fill: 'rgb(var(--muted-foreground))',
                    fontFamily: 'JetBrains Mono Variable',
                  }}
                  interval="preserveStartEnd"
                  minTickGap={16}
                  height="auto"
                />
                <YAxis
                  type="number"
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fontSize: 12,
                    fill: 'rgb(var(--muted-foreground))',
                    fontFamily: 'JetBrains Mono Variable',
                  }}
                  domain={[domain.min, domain.max]}
                  ticks={domain.ticks}
                  niceTicks="none"
                  allowDecimals={false}
                  tickFormatter={formatAxisNumber}
                  width={48}
                />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const bar = payload[0].payload;
                    if (!bar) return null;
                    return (
                      <ChartTooltip
                        title={bar.label}
                        rows={[
                          { label: valueLabel ?? 'Count', value: formatAxisNumber(bar.value) },
                          ...(bar.secondary
                            ? [{ label: bar.secondary.label, value: bar.secondary.value }]
                            : []),
                          ...(bar.stacked
                            ? [{ label: bar.stacked.label, value: formatAxisNumber(bar.stacked.value) }]
                            : []),
                        ]}
                      />
                    );
                  }}
                />
                <Bar isAnimationActive={animated} animationDuration={duration}
                  dataKey="value"
                  radius={hasStacked ? 0 : COLUMN_RADIUS}
                  maxBarSize={34}
                  stackId={hasStacked ? STACK_ID : undefined}
                >
                  {bars.map((bar) => (
                    <Cell key={bar.label} fill={bar.color} />
                  ))}
                </Bar>
                {hasStacked && (
                  <Bar isAnimationActive={animated} animationDuration={duration}
                    dataKey="stackedValue"
                    stackId={STACK_ID}
                    radius={COLUMN_RADIUS}
                    maxBarSize={34}
                  >
                    {bars.map((bar) => (
                      <Cell key={bar.label} fill={bar.stacked?.color ?? MUTED_COLOR} />
                    ))}
                  </Bar>
                )}
                {peak && (
                  <ReferenceDot
                    x={peak.displayLabel}
                    y={peak.value}
                    r={6}
                    fill={peak.color}
                    stroke="rgb(var(--background))"
                    strokeWidth={2}
                    label={{
                      position: 'top',
                      value: 'Peak',
                      fill: 'rgb(var(--muted-foreground))',
                      fontSize: 10,
                      fontFamily: 'JetBrains Mono Variable',
                    }}
                  />
                )}
              </BarChart>
            ) : (
              <BarChart
                layout="vertical"
                data={bars}
                margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
                accessibilityLayer
                title={accessibleTitle}
                desc={accessibleDescription}
              >
                <CartesianGrid stroke="rgb(var(--chart-grid))" strokeDasharray="4 4" horizontal={false} />
                <XAxis
                  type="number"
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fontSize: 12,
                    fill: 'rgb(var(--muted-foreground))',
                    fontFamily: 'JetBrains Mono Variable',
                  }}
                  domain={[domain.min, domain.max]}
                  ticks={domain.ticks}
                  niceTicks="none"
                  allowDecimals={false}
                  tickFormatter={formatAxisNumber}
                  height={28}
                />
                <YAxis
                  type="category"
                  dataKey="displayLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fontSize: 12,
                    fill: 'rgb(var(--muted-foreground))',
                    fontFamily: 'JetBrains Mono Variable',
                  }}
                  width={104}
                />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const bar = payload[0].payload;
                    if (!bar) return null;
                    return (
                      <ChartTooltip
                        title={bar.label}
                        rows={[
                          { label: valueLabel ?? 'Count', value: formatAxisNumber(bar.value) },
                          ...(bar.secondary
                            ? [{ label: bar.secondary.label, value: bar.secondary.value }]
                            : []),
                          ...(bar.stacked
                            ? [{ label: bar.stacked.label, value: formatAxisNumber(bar.stacked.value) }]
                            : []),
                        ]}
                      />
                    );
                  }}
                />
                <Bar isAnimationActive={animated} animationDuration={duration}
                  dataKey="value"
                  radius={hasStacked ? 0 : ROW_RADIUS}
                  barSize={18}
                  maxBarSize={26}
                  stackId={hasStacked ? STACK_ID : undefined}
                >
                  {bars.map((bar) => (
                    <Cell key={bar.label} fill={bar.color} />
                  ))}
                </Bar>
                {hasStacked && (
                  <Bar isAnimationActive={animated} animationDuration={duration}
                    dataKey="stackedValue"
                    stackId={STACK_ID}
                    radius={ROW_RADIUS}
                    barSize={18}
                    maxBarSize={26}
                  >
                    {bars.map((bar) => (
                      <Cell key={bar.label} fill={bar.stacked?.color ?? MUTED_COLOR} />
                    ))}
                  </Bar>
                )}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </ChartFrame>
  );
}
