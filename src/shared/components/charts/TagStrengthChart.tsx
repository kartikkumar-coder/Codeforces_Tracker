import { useChartMotion } from '@/shared/hooks/useChartMotion';
import { useMemo } from 'react';
import {
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { cn } from '@/shared/lib/utils';
import { getSeriesColor } from '@/shared/theme/palette';
import { formatAxisNumber } from '@/shared/components/charts/chartScales';
import { ChartFrame } from '@/shared/components/charts/ChartFrame';
import { ChartTooltip } from '@/shared/components/charts/ChartTooltip';

const LABELLED_POINT_COUNT = 3;
const MUTED_COLOR = 'rgb(var(--muted-foreground))';
const AXIS_LABEL = {
  fill: 'rgb(var(--muted-foreground))',
  fontSize: 11,
  fontFamily: 'JetBrains Mono Variable',
} as const;
const REFERENCE_LABEL = {
  fill: 'rgb(var(--muted-foreground))',
  fontSize: 10,
  fontFamily: 'JetBrains Mono Variable',
} as const;

export interface TagStrengthPoint {
  readonly tag: string;
  readonly solved: number;
  readonly attempted: number;
  readonly solveRate: number;
}

export interface TagStrengthChartProps {
  readonly data: readonly TagStrengthPoint[];
  readonly chartId?: string;
  readonly title?: string;
  readonly description?: string;
  readonly className?: string;
  readonly height?: number;
  readonly overallSolveRate?: number;
}

interface RenderedTagPoint {
  readonly tag: string;
  readonly solved: number;
  readonly attempted: number;
  readonly solveRate: number;
  readonly color: string;
  readonly labelText: string;
}

/** A solve rate is already a percentage, so it is formatted directly - never as a share. */
function formatSolveRate(value: number): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(1)}%`;
}

export function TagStrengthChart({
  data: incomingData,
  chartId = 'tag-strength',
  title = 'Tag strength',
  description,
  className,
  height = 280,
  overallSolveRate,
}: TagStrengthChartProps) {
  const { data, animated, duration } = useChartMotion(incomingData);
  const points = useMemo<RenderedTagPoint[]>(() => {
    const rankByIndex = new Map<number, number>();
    data
      .map((point, index) => ({ point, index }))
      .sort((a, b) => b.point.solved - a.point.solved)
      .slice(0, LABELLED_POINT_COUNT)
      .forEach((entry, rank) => rankByIndex.set(entry.index, rank));

    return data.map((point, index) => {
      const rank = rankByIndex.get(index);
      const isLabelled = rank !== undefined;
      return {
        tag: point.tag,
        solved: point.solved,
        attempted: point.attempted,
        solveRate: point.solveRate,
        color: isLabelled ? getSeriesColor(rank) : MUTED_COLOR,
        labelText: isLabelled ? point.tag : '',
      };
    });
  }, [data]);

  const hasActivity = data.length > 0 && data.some((point) => point.attempted !== 0);
  const state = hasActivity ? 'ready' : 'empty';
  const hasOverallRate =
    overallSolveRate !== undefined &&
    Number.isFinite(overallSolveRate) &&
    overallSolveRate > 0 &&
    overallSolveRate < 100;

  return (
    <ChartFrame
      chartId={chartId}
      title={title}
      description={description}
      state={state}
      height={height}
      className={cn('w-full', className)}
      emptyMessage="No tag activity yet."
      tableData={{
        columns: ['Tag', 'Solved', 'Attempted', 'Solve rate'],
        rows: points.map((point) => [point.tag, formatAxisNumber(point.solved), formatAxisNumber(point.attempted), formatSolveRate(point.solveRate)]),
        note: `Reference lines: 50% solve rate${hasOverallRate ? ` and ${formatSolveRate(overallSolveRate!)} overall` : ''}.`,
      }}
    >
      {({ title: accessibleTitle, description: accessibleDescription }) => (
        <div className="w-full">
          <ResponsiveContainer width="100%" height={height}>
            <ScatterChart
              margin={{ top: 20, right: 24, bottom: 30, left: 56 }}
              accessibilityLayer
              title={accessibleTitle}
              desc={accessibleDescription}
            >
              <CartesianGrid stroke="rgb(var(--chart-grid))" strokeDasharray="4 4" />
              <XAxis
                type="number"
                dataKey="solveRate"
            domain={[0, 108]}
            ticks={[0, 25, 50, 75, 100]}
                tickFormatter={(value: number) => `${value}%`}
                axisLine={false}
                tickLine={false}
                tick={{
                  fontSize: 11,
                  fill: 'rgb(var(--muted-foreground))',
                  fontFamily: 'JetBrains Mono Variable',
                }}
                label={{ value: 'Solve rate', position: 'insideBottom', offset: -16, ...AXIS_LABEL }}
              />
              <YAxis
                type="number"
                dataKey="solved"
                axisLine={false}
                tickLine={false}
                tick={{
                  fontSize: 11,
                  fill: 'rgb(var(--muted-foreground))',
                  fontFamily: 'JetBrains Mono Variable',
                }}
                tickFormatter={formatAxisNumber}
                width={48}
                label={{ value: 'Problems solved', angle: -90, position: 'insideLeft', ...AXIS_LABEL }}
              />
              <ZAxis dataKey="attempted" range={[60, 400]} />
              <ReferenceLine
                x={50}
                stroke="rgb(var(--muted-foreground))"
                strokeDasharray="4 4"
                label={{ value: '50% solve rate', ...REFERENCE_LABEL }}
              />
              {hasOverallRate && (
                <ReferenceLine
                  x={overallSolveRate}
                  stroke="rgb(var(--muted-foreground))"
                  strokeDasharray="4 4"
                  label={{ value: 'your solve rate', ...REFERENCE_LABEL }}
                />
              )}
              <RechartsTooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload;
                  if (!point) return null;
                  return (
                    <ChartTooltip
                      title={point.tag}
                      rows={[
                        { label: 'Solved', value: formatAxisNumber(point.solved) },
                        { label: 'Attempted', value: formatAxisNumber(point.attempted) },
                        { label: 'Solve rate', value: formatSolveRate(point.solveRate) },
                      ]}
                    />
                  );
                }}
              />
              <Scatter isAnimationActive={animated} animationDuration={duration} data={points} fill="rgb(var(--chart-series-1))">
                {points.map((point) => (
                  <Cell key={point.tag} fill={point.color} />
                ))}
                <LabelList dataKey="labelText" position="top" />
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartFrame>
  );
}
