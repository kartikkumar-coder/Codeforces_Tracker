import { useChartMotion } from '@/shared/hooks/useChartMotion';
import { useMemo } from 'react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { cn } from '@/shared/lib/utils';
import { formatAxisNumber, formatPercent } from '@/shared/components/charts/chartScales';
import { ChartFrame } from '@/shared/components/charts/ChartFrame';
import { ChartTooltip } from '@/shared/components/charts/ChartTooltip';

export interface DonutSlice {
  readonly name: string;
  readonly value: number;
  readonly color: string;
}

export interface DonutChartProps {
  data: readonly DonutSlice[];
  chartId?: string;
  title?: string;
  description?: string;
  centerLabel?: string;
  className?: string;
  height?: number;
}

export function DonutChart({
  data: incomingData,
  chartId = 'submission-verdicts',
  title = 'Submission verdicts',
  description,
  centerLabel = 'Submissions',
  className,
  height = 280,
}: DonutChartProps) {
  const { data, animated, duration } = useChartMotion(incomingData);
  const slices = useMemo(() => data.filter((slice) => slice.value > 0), [data]);
  const total = useMemo(() => slices.reduce((sum, slice) => sum + slice.value, 0), [slices]);
  const state = slices.length === 0 || total === 0 ? 'empty' : 'ready';

  return (
    <ChartFrame
      chartId={chartId}
      title={title}
      description={description}
      state={state}
      height={height}
      className={cn('@container w-full', className)}
      emptyMessage="No submissions to break down yet."
      tableData={{
        columns: ['Category', centerLabel, 'Share'],
        rows: slices.map((slice) => [slice.name, formatAxisNumber(slice.value), formatPercent(slice.value, total)]),
      }}
    >
      {({ title: accessibleTitle, description: accessibleDescription }) => (
        <div className="flex flex-col @md:flex-row items-center gap-6">
          <div className="relative w-full @md:w-1/2 flex justify-center">
            <div className="w-full aspect-square mx-auto" style={{ maxWidth: height, maxHeight: height }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart
                  accessibilityLayer
                  title={accessibleTitle}
                  desc={accessibleDescription}
                >
                  <Pie isAnimationActive={animated} animationDuration={duration}
                    data={slices}
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="88%"
                    paddingAngle={2}
                    dataKey="value"
                    nameKey="name"
                    label={false}
                    stroke="none"
                  >
                    {slices.map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const slice = payload[0].payload;
                      if (!slice) return null;
                      return (
                        <ChartTooltip
                          title={slice.name}
                          rows={[
                            { label: 'Submissions', value: formatAxisNumber(slice.value) },
                            { label: 'Share', value: formatPercent(slice.value, total) },
                          ]}
                        />
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center px-2">
                <p className="text-xs text-[rgb(var(--muted-foreground))]">{centerLabel}</p>
                <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[rgb(var(--foreground))] leading-tight">
                  {formatAxisNumber(total)}
                </p>
              </div>
            </div>
          </div>
          <div className="relative w-full @md:w-1/2">
            <div className="max-h-[300px] overflow-y-auto pr-2 space-y-1" tabIndex={0} role="region" aria-label={`${title} legend`}>
              {slices.map((slice) => (
                <div
                  key={slice.name}
                  className="flex items-center gap-3 rounded-lg px-3 py-1.5 bg-[rgb(var(--card))] border border-[rgb(var(--card-border))]"
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span className="flex-1 min-w-0 break-normal text-sm font-medium text-[rgb(var(--foreground))]">
                    {slice.name}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-[rgb(var(--muted-foreground))]">
                    {formatAxisNumber(slice.value)} ({formatPercent(slice.value, total)})
                  </span>
                </div>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[rgb(var(--card))] to-transparent"
            />
          </div>
        </div>
      )}
    </ChartFrame>
  );
}
