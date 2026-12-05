export interface HeatmapMonthLabel {
  readonly month: string;
  readonly x: number;
}

export interface HeatmapWeek {
  readonly days: readonly Date[];
}

export function getYearStartDate(year: number): Date {
  return new Date(Date.UTC(year, 0, 1));
}

export function getYearEndDate(year: number): Date {
  return new Date(Date.UTC(year, 11, 31, 23, 59, 59));
}

export function dateKey(date: Date): string {
  return date.toISOString().split('T')[0];
}

export function buildWeeks(startDate: Date, endDate: Date): Date[][] {
  const weeks: Date[][] = [];
  const cursor = new Date(startDate);
  cursor.setUTCDate(cursor.getUTCDate() - cursor.getUTCDay());
  while (cursor <= endDate) {
    const week: Date[] = [];
    for (let day = 0; day < 7; day += 1) {
      const date = new Date(cursor);
      date.setUTCDate(date.getUTCDate() + day);
      week.push(date);
    }
    weeks.push(week);
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return weeks;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * One label per month, placed at the week that contains the first of that month.
 * A week that starts in the previous December never produces a stray label.
 */
export function buildMonthLabels(
  weeks: readonly (readonly Date[])[],
  displayYear: number,
  cellSize: number,
  gap: number
): HeatmapMonthLabel[] {
  const labels: HeatmapMonthLabel[] = [];
  for (let month = 0; month < 12; month += 1) {
    const firstOfMonth = Date.UTC(displayYear, month, 1);
    const weekIndex = weeks.findIndex((week) =>
      week.some((day) => day.getTime() === firstOfMonth)
    );
    if (weekIndex < 0) continue;
    labels.push({
      month: MONTH_NAMES[month],
      x: weekIndex * (cellSize + gap) + cellSize / 2,
    });
  }
  return labels;
}
