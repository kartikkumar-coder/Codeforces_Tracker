import { useChartMotion } from '@/shared/hooks/useChartMotion';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/shared/lib/utils';
import { getRatingTier } from '@/shared/theme/palette';
import { formatAxisNumber, formatPercent, niceCountDomain } from '@/shared/components/charts/chartScales';
import { ChartFrame } from '@/shared/components/charts/ChartFrame';
import { ChartTooltip } from '@/shared/components/charts/ChartTooltip';

export interface RatingDistributionChartProps {
  data: Record<number, number>;
  chartId?: string;
  title?: string;
  description?: string;
  className?: string;
  height?: number;
}

interface DistributionPoint {
  readonly rating: number;
  readonly count: number;
  readonly tierName: string;
  readonly tierAbbreviation: string;
  readonly color: string;
}

export function RatingDistributionChart({
  data: incomingData,
  chartId = 'rating-distribution',
  title = 'Rating distribution',
  description,
  className,
  height = 280,
}: RatingDistributionChartProps) {
  const { data, animated, duration } = useChartMotion(incomingData);
  const points = useMemo<DistributionPoint[]>(
    () =>
      Object.entries(data)
        .map(([rating, count]) => {
          const numericRating = Number(rating);
          const tier = getRatingTier(numericRating);
          return {
            rating: numericRating,
            count,
            tierName: tier.name,
            tierAbbreviation: tier.abbreviation,
            color: tier.color,
          };
        })
        .sort((a, b) => a.rating - b.rating),
    [data]
  );

  const total = useMemo(() => points.reduce((sum, point) => sum + point.count, 0), [points]);
  const domain = useMemo(() => niceCountDomain(points.map((point) => point.count)), [points]);
  const state = points.length === 0 ? 'empty' : 'ready';

  return (
    <ChartFrame
      chartId={chartId}
      title={title}
      description={description}
      state={state}
      height={height}
      className={cn('w-full', className)}
      emptyMessage="No solved problems to distribute yet."
      tableData={{
        columns: ['Problem rating', 'Solved', 'Share'],
        rows: points.map((point) => [formatAxisNumber(point.rating), formatAxisNumber(point.count), formatPercent(point.count, total)]),
      }}
    >
      {({ title: accessibleTitle, description: accessibleDescription }) => (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={points}
            margin={{ top: 16, right: 16, bottom: 8, left: 4 }}
            accessibilityLayer
            title={accessibleTitle}
            desc={accessibleDescription}
          >
            <CartesianGrid stroke="rgb(var(--chart-grid))" strokeDasharray="4 4" vertical={false} />
            <XAxis
              type="category"
              dataKey="rating"
              axisLine={false}
              tickLine={false}
              tick={{
                fontSize: 12,
                fill: 'rgb(var(--muted-foreground))',
                fontFamily: 'JetBrains Mono Variable',
              }}
              tickFormatter={formatAxisNumber}
              minTickGap={12}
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
              width={48}
            />
            <RechartsTooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const point = payload[0].payload;
                if (!point) return null;
                return (
                  <ChartTooltip
                    title={`${point.tierName} (${point.tierAbbreviation})`}
                    rows={[
                      { label: 'Problem rating', value: formatAxisNumber(point.rating) },
                      { label: 'Solved', value: point.count.toLocaleString() },
                    ]}
                    footer={formatPercent(point.count, total)}
                  />
                );
              }}
            />
            <Bar isAnimationActive={animated} animationDuration={duration} dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={28}>
              {points.map((point) => (
                <Cell key={point.rating} fill={point.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartFrame>
  );
}
