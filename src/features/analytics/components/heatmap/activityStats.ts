import { calculateActivityStreaks } from '@/features/analytics/model/stats';

export interface ActivityYearStats {
  readonly total: number;
  readonly maxDay: number;
  readonly activeDays: number;
  readonly avgPerDay: number;
  readonly currentStreak: number;
  readonly maxStreak: number;
}

export function computeActivityYearStats(yearlyData: Record<string, number>): ActivityYearStats {
  const counts = Object.values(yearlyData);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const maxDay = counts.length > 0 ? Math.max(...counts) : 0;
  const activeDays = counts.filter((count) => count > 0).length;
  const avgPerDay = activeDays > 0 ? total / activeDays : 0;
  const { currentStreak, maxStreak } = calculateActivityStreaks(yearlyData);

  return {
    total,
    maxDay,
    activeDays,
    avgPerDay: Math.round(avgPerDay * 10) / 10,
    currentStreak,
    maxStreak,
  };
}
