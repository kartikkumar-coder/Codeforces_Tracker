import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { getLocalDayKey } from '@/features/analytics/model/stats';
import { heatmapBucket } from '@/shared/components/charts/chartScales';
import { heatFill, heatFutureFill } from '@/features/analytics/components/heatmap/heatScales';
import {
  buildMonthLabels,
  buildWeeks,
  dateKey,
  getYearEndDate,
  getYearStartDate,
} from '@/features/analytics/components/heatmap/heatmapGrid';

export interface HeatmapProps {
  data: Record<string, number>;
  year?: number;
  className?: string;
  showTooltip?: boolean;
  cellSize?: number;
  gap?: number;
  maxValue?: number;
  containerWidth?: number;
}

const calendarDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

function formatCalendarDate(day: string): string {
  return calendarDateFormat.format(new Date(day));
}

const WEEKDAY_LABELS = ['Mon', 'Wed', 'Fri'];
const CURRENT_YEAR = new Date().getFullYear();

interface HoveredCell {
  readonly date: string;
  readonly count: number;
  readonly x: number;
  readonly y: number;
  readonly weekIndex: number;
  readonly dayIndex: number;
}

export const Heatmap = memo(function Heatmap({
  data,
  year,
  className,
  showTooltip = true,
  cellSize = 12,
  gap = 2,
  maxValue,
  containerWidth,
}: HeatmapProps) {
  const [hoveredCell, setHoveredCell] = useState<HoveredCell | null>(null);
  const [activeCell, setActiveCell] = useState<HoveredCell | null>(null);
  const [dynamicCellSize, setDynamicCellSize] = useState(cellSize);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const displayYear = year ?? CURRENT_YEAR;
  const startDate = useMemo(() => getYearStartDate(displayYear), [displayYear]);
  const endDate = useMemo(() => getYearEndDate(displayYear), [displayYear]);

  const filteredData = useMemo(() => {
    const entries = Object.entries(data).filter(([dateStr]) => {
      const parsed = new Date(`${dateStr}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) return false;
      return parsed.getUTCFullYear() === displayYear;
    });
    return Object.fromEntries(entries);
  }, [data, displayYear]);

  const weeks = useMemo(() => buildWeeks(startDate, endDate), [startDate, endDate]);
  const weekDayLabels = WEEKDAY_LABELS;

  const monthLabels = useMemo(
    () => buildMonthLabels(weeks, displayYear, dynamicCellSize, gap),
    [weeks, displayYear, dynamicCellSize, gap]
  );

  useEffect(() => {
    const updateCellSize = () => {
      const container = containerRef.current;
      if (!container) return;
      const width = containerWidth ?? container.clientWidth;
      if (width === 0) return;
      const maxWeeks = 53;
      const availableWidth = width - 52;
      const calculated = Math.max(8, Math.min(16, Math.floor((availableWidth - (maxWeeks - 1) * gap) / maxWeeks)));
      setDynamicCellSize(calculated);
    };

    updateCellSize();
    window.addEventListener('resize', updateCellSize);
    return () => window.removeEventListener('resize', updateCellSize);
  }, [containerWidth, gap]);

  const maxCount = useMemo(() => {
    if (maxValue !== undefined) return maxValue;
    const values = Object.values(filteredData);
    return values.length > 0 ? Math.max(...values) : 1;
  }, [filteredData, maxValue]);

  const weekCount = weeks.length;
  const gridWidth = weekCount * (dynamicCellSize + gap);
  const gridHeight = 7 * (dynamicCellSize + gap);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || displayYear !== new Date().getFullYear() || scroller.scrollWidth <= scroller.clientWidth) return;

    const today = getLocalDayKey(Date.now() / 1000);
    const currentWeek = weeks.findIndex(week => week.some(day => dateKey(day) === today));
    if (currentWeek >= 0) {
      scroller.scrollLeft = Math.max(0, (currentWeek + 1) * (dynamicCellSize + gap) - scroller.clientWidth);
    }
  }, [displayYear, dynamicCellSize, gap, weeks]);

  const moveActiveCell = (weekDelta: number, dayDelta: number) => {
    const current = activeCell ?? hoveredCell;
    const baseWeek = current ? current.weekIndex : 0;
    const baseDay = current ? current.dayIndex : 0;
    const nextWeek = Math.min(Math.max(baseWeek + weekDelta, 0), weekCount - 1);
    const nextDay = Math.min(Math.max(baseDay + dayDelta, 0), 6);
    const date = weeks[nextWeek]?.[nextDay];
    if (!date) return;
    const key = dateKey(date);
    const count = filteredData[key] ?? 0;
    const scroller = scrollerRef.current;
    const offset = nextWeek * (dynamicCellSize + gap);
    if (scroller && (offset < scroller.scrollLeft || offset + dynamicCellSize > scroller.scrollLeft + scroller.clientWidth)) {
      scroller.scrollLeft = offset;
    }
    setActiveCell({
      date: key,
      count,
      x: nextWeek * (dynamicCellSize + gap),
      y: nextDay * (dynamicCellSize + gap),
      weekIndex: nextWeek,
      dayIndex: nextDay,
    });
  };

  const readout = activeCell
    ? `${activeCell.count} ${activeCell.count === 1 ? 'submission' : 'submissions'} on ${formatCalendarDate(activeCell.date)}`
    : '';

  const tooltipCell = activeCell ?? hoveredCell;
  const tooltipOnRight = tooltipCell ? tooltipCell.weekIndex < weekCount * 0.7 : true;
  const tooltipOnBottom = tooltipCell ? tooltipCell.dayIndex < 5 : true;

  return (
    <div
      data-chart-id="contribution-heatmap"
      className={cn('flex flex-col items-start w-full', className)}
      ref={containerRef}
    >
      <p className="mb-2 text-xs text-[rgb(var(--muted-foreground))] lg:hidden">Swipe to see earlier or later weeks.</p>
      <div className="flex items-start w-full">
        <div className="flex flex-col items-end pr-3 flex-shrink-0">
          {weekDayLabels.map((label) => (
            <span
              key={label}
              className="text-[10px] font-medium text-[rgb(var(--muted-foreground))] select-none whitespace-nowrap"
              style={{ height: (dynamicCellSize + gap) * 2, lineHeight: `${dynamicCellSize + gap}px` }}
            >
              {label}
            </span>
          ))}
        </div>

        <div ref={scrollerRef} className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain pb-2">
          <svg
            role="img"
            tabIndex={0}
            aria-label={`Daily submission activity for ${displayYear}`}
            width={gridWidth}
            height={gridHeight}
            className="block"
            onMouseLeave={() => setHoveredCell(null)}
            onBlur={() => setActiveCell(null)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') {
                event.preventDefault();
                moveActiveCell(1, 0);
              } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                moveActiveCell(-1, 0);
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                moveActiveCell(0, 1);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                moveActiveCell(0, -1);
              } else if (event.key === 'Escape') {
                setActiveCell(null);
              }
            }}
          >
            <title>{`Submission activity for ${displayYear}`}</title>
            <desc>{`Each square is one day. Darker squares mean more submissions, up to ${maxCount} per day.`}</desc>

            {weeks.map((week, weekIndex) =>
              week.map((day, dayIndex) => {
                const key = dateKey(day);
                const isOutsideYear = day < startDate || day > endDate;
                const count = filteredData[key] ?? 0;
                const bucket = heatmapBucket(count, maxCount);
                const x = weekIndex * (dynamicCellSize + gap);
                const y = dayIndex * (dynamicCellSize + gap);
                const isActive = activeCell?.date === key;

                return (
                  <rect
                    key={key}
                    x={x}
                    y={y}
                    width={dynamicCellSize}
                    height={dynamicCellSize}
                    rx={3}
                    ry={3}
                    fill={isOutsideYear ? heatFutureFill() : heatFill(bucket)}
                    stroke={isActive ? 'rgb(var(--foreground))' : 'transparent'}
                    strokeWidth={isActive ? 1.5 : 0}
                    className={isOutsideYear ? undefined : 'cursor-pointer'}
                    onMouseEnter={() =>
                      setHoveredCell({ date: key, count, x, y, weekIndex, dayIndex })
                    }
                    onFocus={() =>
                      setActiveCell({ date: key, count, x, y, weekIndex, dayIndex })
                    }
                  />
                );
              })
            )}

            {showTooltip && tooltipCell && (
              <g
                transform={`translate(${tooltipOnRight ? tooltipCell.x + dynamicCellSize + 6 : tooltipCell.x - 130}, ${tooltipOnBottom ? tooltipCell.y - 4 : tooltipCell.y - 38})`}
                pointerEvents="none"
              >
                <rect
                  x={0}
                  y={0}
                  width={124}
                  height={34}
                  rx={6}
                  fill="rgb(var(--card))"
                  stroke="rgb(var(--card-border))"
                />
                <text
                  x={8}
                  y={15}
                  fontSize={11}
                  fontFamily="JetBrains Mono Variable"
                  fill="rgb(var(--foreground))"
                >
                  {`${tooltipCell.count} ${tooltipCell.count === 1 ? 'submission' : 'submissions'}`}
                </text>
                <text
                  x={8}
                  y={28}
                  fontSize={10}
                  fontFamily="JetBrains Mono Variable"
                  fill="rgb(var(--muted-foreground))"
                >
                  {formatCalendarDate(tooltipCell.date)}
                </text>
              </g>
            )}
          </svg>

          <div
            className="relative flex h-5 items-center pt-3 text-[10px] font-medium text-[rgb(var(--muted-foreground))] select-none"
            style={{ width: gridWidth }}
          >
            {monthLabels.map(({ month, x }) => (
              <span
                key={month}
                className="absolute whitespace-nowrap"
                style={{ left: x, transform: 'translateX(-50%)' }}
              >
                {month}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {readout}
      </div>
    </div>
  );
});

Heatmap.displayName = 'Heatmap';
