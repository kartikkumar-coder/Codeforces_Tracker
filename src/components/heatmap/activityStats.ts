export interface ActivityYearStats {
  readonly total: number;
  readonly maxDay: number;
  readonly activeDays: number;
  readonly avgPerDay: number;
  readonly currentStreak: number;
  readonly maxStreak: number;
}

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

export function computeActivityYearStats(yearlyData: Record<string, number>): ActivityYearStats {
  const counts = Object.values(yearlyData);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const maxDay = counts.length > 0 ? Math.max(...counts) : 0;
  const activeDays = counts.filter((count) => count > 0).length;
  const avgPerDay = activeDays > 0 ? total / activeDays : 0;

  let currentStreak = 0;
  let maxStreak = 0;
  let runningStreak = 0;
  const sortedDates = Object.keys(yearlyData).sort();

  for (let index = 0; index < sortedDates.length; index += 1) {
    const date = new Date(sortedDates[index]);
    if (index === 0) {
      runningStreak = 1;
    } else {
      const previousDate = new Date(sortedDates[index - 1]);
      const diffDays = Math.floor(
        (date.getTime() - previousDate.getTime()) / (1000 * 60 * 60 * 24)
      );
      runningStreak = diffDays === 1 ? runningStreak + 1 : 1;
    }
    maxStreak = Math.max(maxStreak, runningStreak);
  }

  const today = startOfToday();
  const lastDate = sortedDates.length > 0 ? new Date(sortedDates[sortedDates.length - 1]) : null;
  if (lastDate) {
    const diffDays = Math.floor((today.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 1) currentStreak = runningStreak;
  }

  return {
    total,
    maxDay,
    activeDays,
    avgPerDay: Math.round(avgPerDay * 10) / 10,
    currentStreak,
    maxStreak,
  };
}
