import { useChartMotion } from '@/shared/hooks/useChartMotion';
import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/shared/lib/utils';
import { formatAxisNumber, formatDelta } from '@/shared/components/charts/chartScales';
import { ChartFrame } from '@/shared/components/charts/ChartFrame';
import { ChartLegend } from '@/shared/components/charts/ChartLegend';
import { ChartTooltip } from '@/shared/components/charts/ChartTooltip';
import { useChartIds } from '@/shared/components/charts/useChartIds';
import { buildRatingModel, formatTimeAxisLabel, ratingTableData, type MilestoneDirection } from '@/shared/components/charts/ratingChartModel';
import type { RatingPoint } from '@/shared/components/charts/ratingChartTypes';

export type { RatingPoint } from '@/shared/components/charts/ratingChartTypes';

export interface RatingChartProps {
  data: readonly RatingPoint[];
  chartId?: string;
  title?: string;
  description?: string;
  className?: string;
  height?: number;
  animate?: boolean;
  showMilestones?: boolean;
}

const SERIES_COLOR = 'rgb(var(--chart-series-1))';

function RatingAxisTick({ x, y, payload, labels, first, last, timeSpan }: {
  x?: number; y?: number; payload?: { value: string | number };
  labels: ReadonlyMap<string, string>; first: number; last: number; timeSpan?: number;
}) {
  if (x === undefined || y === undefined || !payload) return null;
  const index = Number(payload.value);
  // Anchor the endpoint labels inside the plot instead of centering them on its edges.
  const anchor = index === first ? 'start' : index === last ? 'end' : 'middle';
  return (
    <text x={x} y={y + 15} textAnchor={anchor} fill="rgb(var(--muted-foreground))"
      fontFamily="JetBrains Mono Variable, monospace" fontSize={12}>
      {timeSpan !== undefined ? formatTimeAxisLabel(index, timeSpan) : labels.get(String(payload.value)) ?? payload.value}
    </text>
  );
}

function MilestoneShape({
  cx,
  cy,
  color,
  direction,
}: {
  cx?: number;
  cy?: number;
  color: string;
  direction: MilestoneDirection;
}) {
  if (cx === undefined || cy === undefined) return null;
  if (direction === 'peak') {
    return (
      <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fill={color} fontSize={13}>
        ★
      </text>
    );
  }
  if (direction === 'circle') {
    return <circle cx={cx} cy={cy} r={4} fill={color} stroke="rgb(var(--background))" strokeWidth={1.5} />;
  }
  const arm = 5;
  const points =
    direction === 'up'
      ? `${cx},${cy - arm} ${cx - arm},${cy + arm} ${cx + arm},${cy + arm}`
      : `${cx},${cy + arm} ${cx - arm},${cy - arm} ${cx + arm},${cy - arm}`;
  return <polygon points={points} fill={color} stroke="rgb(var(--background))" strokeWidth={1.5} />;
}

export function RatingChart({
  data: incomingData,
  chartId = 'rating-progress',
  title = 'Rating progress',
  description,
  className,
  height = 300,
  animate = true,
  showMilestones = true,
}: RatingChartProps) {
  const areaGradientId = useChartIds('rating-area');

  const { data, animated, duration } = useChartMotion(incomingData);
  const model = useMemo(() => buildRatingModel(data, showMilestones), [data, showMilestones]);
  const { points, axisLabels, domain, peakRating, milestoneIndexes, legendItems } = model;
  const tableData = useMemo(() => ratingTableData(data), [data]);
  const timeDomain = model.timeDomain;
  const timeSpan = timeDomain ? timeDomain[1] - timeDomain[0] : undefined;
  const timeTicks = timeDomain ? Array.from({ length: 5 }, (_, index) =>
    timeDomain[0] + (timeDomain[1] - timeDomain[0]) * index / 4
  ) : undefined;
  const state = points.length === 0 ? 'empty' : model.hasInvalidValue ? 'error' : 'ready';

  return (
    <ChartFrame
      chartId={chartId}
      title={title}
      description={description}
      state={state}
      height={height}
      className={cn('w-full', className)}
      errorMessage="The rating history contains a value that is not a number."
      emptyMessage="No rated contests yet."
      tableData={tableData}
    >
      {({ title: accessibleTitle, description: accessibleDescription }) => (
        <div className="w-full">
          <ResponsiveContainer width="100%" height={height}>
            <AreaChart
              data={points}
              margin={{ top: 24, right: 16, bottom: 16, left: 8 }}
              accessibilityLayer
              title={accessibleTitle}
              desc={accessibleDescription}
            >
              <defs>
                <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES_COLOR} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={SERIES_COLOR} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgb(var(--chart-grid))" strokeDasharray="4 4" vertical={false} />
              <XAxis
                dataKey={timeDomain ? 'timestamp' : 'axisKey'}
                type={timeDomain ? 'number' : 'category'}
                domain={timeDomain ? [...timeDomain] : undefined}
                ticks={timeTicks}
                allowDataOverflow={!!timeDomain}
                axisLine={false}
                tickLine={false}
                tick={<RatingAxisTick labels={timeDomain ? new Map() : axisLabels}
                  first={timeDomain?.[0] ?? 0} last={timeDomain?.[1] ?? points.length - 1} timeSpan={timeSpan} />}
                tickFormatter={(key: string | number) => timeSpan !== undefined ? formatTimeAxisLabel(Number(key), timeSpan) : axisLabels.get(String(key)) ?? String(key)}
                interval="preserveStartEnd"
                minTickGap={36}
                height="auto"
              />
              <YAxis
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
                width={56}
              />
              <RechartsTooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload;
                  if (!point) return null;
                  const delta = formatDelta(point.change);
                  return (
                    <ChartTooltip
                      title={point.contestLabel}
                      rows={[
                        { label: 'Rating', value: formatAxisNumber(point.rating) },
                        ...(point.change !== 0
                          ? [
                              {
                                label: 'Change',
                                value: delta.text,
                                tone: delta.tone,
                                glyph: delta.glyph,
                              },
                            ]
                          : []),
                      ]}
                      footer={point.tierName}
                    />
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="rating"
                stroke={SERIES_COLOR}
                strokeWidth={2.5}
                fill={`url(#${areaGradientId})`}
                isAnimationActive={animate && animated}
                animationDuration={duration}
                dot={points.length === 1 ? { r: 4, fill: SERIES_COLOR } : false}
                activeDot={{
                  r: 6,
                  fill: SERIES_COLOR,
                  stroke: 'rgb(var(--background))',
                  strokeWidth: 2,
                }}
              />
              {points.map((point, index) => {
                if (!milestoneIndexes.has(index)) return null;
                const isPeak = point.rating === peakRating;
                const direction: MilestoneDirection = isPeak
                  ? 'peak'
                  : point.change > 0
                    ? 'up'
                    : point.change < 0
                      ? 'down'
                      : 'circle';
                const delta = formatDelta(point.change);
                // Dense histories use markers and the tooltip; printed deltas overlap at small widths.
                const labelsThisMilestone = points.length <= 40 && Math.abs(point.change) >= 50 && !isPeak;
                const labelAbove = index % 2 === 0;
                const markerColor = isPeak ? 'rgb(var(--chart-rank-lgm))' : delta.color;
                return (
                  <ReferenceDot
                    key={point.axisKey}
                    x={timeDomain ? point.timestamp : point.axisKey}
                    y={point.rating}
                    r={6}
                    shape={<MilestoneShape color={markerColor} direction={direction} />}
                    label={
                      labelsThisMilestone
                        ? {
                            position: labelAbove ? 'top' : 'bottom',
                            value: delta.text,
                            fill: delta.color,
                            fontSize: 10,
                            fontFamily: 'JetBrains Mono Variable',
                            fontWeight: 600,
                          }
                        : undefined
                    }
                  />
                );
              })}
            </AreaChart>
          </ResponsiveContainer>
          <ChartLegend items={legendItems} className="mt-3" />
        </div>
      )}
    </ChartFrame>
  );
}
