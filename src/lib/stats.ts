import type { CFRatingChange, CFSubmission, CFProblem, CFProblemStats } from '@/types';

export const SUBMISSION_FETCH_LIMIT = 10_000;

export function calculateProblemStats(submissions: CFSubmission[]): CFProblemStats {
  const acceptedSubmissions = submissions.filter(s => s.verdict === 'OK');
  const solvedProblems = new Map<string, CFSubmission>();
  
  for (const sub of acceptedSubmissions) {
    const key = `${sub.problem.contestId}-${sub.problem.index}`;
    const creationTime = sub.creationTimeSeconds;
    const existing = solvedProblems.get(key);
    if (!existing || creationTime < existing.creationTimeSeconds) {
      solvedProblems.set(key, sub);
    }
  }

  const attemptedProblems = new Set<string>();
  for (const sub of submissions) {
    attemptedProblems.add(`${sub.problem.contestId}-${sub.problem.index}`);
  }

  const ratingDistribution: Record<number, number> = {};
  const tagDistribution: Record<string, number> = {};
  const languageDistribution: Record<string, number> = {};
  const verdictDistribution: Record<string, number> = {};
  const heatmapData: Record<string, number> = {};

  for (const sub of solvedProblems.values()) {
    if (sub.problem.rating) {
      ratingDistribution[sub.problem.rating] = (ratingDistribution[sub.problem.rating] || 0) + 1;
    }
    for (const tag of sub.problem.tags) {
      tagDistribution[tag] = (tagDistribution[tag] || 0) + 1;
    }
  }

  for (const sub of submissions) {
    languageDistribution[sub.programmingLanguage] = (languageDistribution[sub.programmingLanguage] || 0) + 1;
    verdictDistribution[sub.verdict] = (verdictDistribution[sub.verdict] || 0) + 1;
    
    const date = new Date(sub.creationTimeSeconds * 1000).toISOString().split('T')[0];
    heatmapData[date] = (heatmapData[date] || 0) + 1;
  }

  const sortedDates = Object.keys(heatmapData).sort();
  let currentStreak = 0;
  let maxStreak = 0;
  let tempStreak = 0;
  let lastDate: Date | null = null;

  for (const dateStr of sortedDates) {
    const date = new Date(dateStr);
    if (lastDate) {
      const diffDays = Math.floor((date.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        tempStreak++;
      } else if (diffDays > 1) {
        tempStreak = 1;
      }
    } else {
      tempStreak = 1;
    }
    maxStreak = Math.max(maxStreak, tempStreak);
    lastDate = date;
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  
  if (lastDate) {
    const diffDays = Math.floor((today.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0 || diffDays === 1) {
      currentStreak = tempStreak;
    } else {
      currentStreak = 0;
    }
  }

  return {
    solvedCount: solvedProblems.size,
    attemptedCount: attemptedProblems.size,
    ratingDistribution,
    tagDistribution,
    languageDistribution,
    verdictDistribution,
    heatmapData,
    streakData: {
      currentStreak,
      maxStreak,
      lastSubmissionDate: lastDate ? lastDate.toISOString().split('T')[0] : '',
    },
  };
}

export function getSolvedProblemsByRating(submissions: CFSubmission[]): Map<number, CFProblem[]> {
  const solved = new Map<string, CFSubmission>();
  for (const sub of submissions.filter(s => s.verdict === 'OK')) {
    const key = `${sub.problem.contestId}-${sub.problem.index}`;
    const creationTime = sub.creationTimeSeconds;
    const existing = solved.get(key);
    if (!existing || creationTime < existing.creationTimeSeconds) {
      solved.set(key, sub);
    }
  }

  const byRating = new Map<number, CFProblem[]>();
  for (const sub of solved.values()) {
    if (sub.problem.rating) {
      const rating = sub.problem.rating;
      if (!byRating.has(rating)) byRating.set(rating, []);
      byRating.get(rating)!.push(sub.problem);
    }
  }
  return byRating;
}

export function getTagStats(submissions: CFSubmission[]) {
  const tagStats = new Map<string, { solved: number; attempted: number; problems: CFProblem[] }>();
  
  const solvedKeys = new Set<string>();
  for (const sub of submissions.filter(s => s.verdict === 'OK')) {
    solvedKeys.add(`${sub.problem.contestId}-${sub.problem.index}`);
  }

  for (const sub of submissions) {
    const key = `${sub.problem.contestId}-${sub.problem.index}`;
    for (const tag of sub.problem.tags) {
      if (!tagStats.has(tag)) {
        tagStats.set(tag, { solved: 0, attempted: 0, problems: [] });
      }
      const stat = tagStats.get(tag)!;
      stat.attempted++;
      if (solvedKeys.has(key) && !stat.problems.some(p => `${p.contestId}-${p.index}` === key)) {
        stat.solved++;
        stat.problems.push(sub.problem);
      }
    }
  }

  return Array.from(tagStats.entries())
    .map(([tag, data]) => ({ tag, ...data, solveRate: data.attempted > 0 ? (data.solved / data.attempted) * 100 : 0 }))
    .sort((a, b) => b.solved - a.solved);
}

export function getLanguageStats(submissions: CFSubmission[]) {
  const langStats = new Map<string, { count: number; accepted: number }>();
  
  for (const sub of submissions) {
    if (!langStats.has(sub.programmingLanguage)) {
      langStats.set(sub.programmingLanguage, { count: 0, accepted: 0 });
    }
    const stat = langStats.get(sub.programmingLanguage)!;
    stat.count++;
    if (sub.verdict === 'OK') stat.accepted++;
  }

  return Array.from(langStats.entries())
    .map(([language, data]) => ({ language, ...data, successRate: data.count > 0 ? (data.accepted / data.count) * 100 : 0 }))
    .sort((a, b) => b.count - a.count);
}

export function getVerdictStats(submissions: CFSubmission[]) {
  const verdictStats = new Map<string, number>();
  
  for (const sub of submissions) {
    verdictStats.set(sub.verdict, (verdictStats.get(sub.verdict) || 0) + 1);
  }

  return Array.from(verdictStats.entries())
    .map(([verdict, count]) => ({ verdict, count }))
    .sort((a, b) => b.count - a.count);
}

export function getMonthlyActivity(submissions: CFSubmission[]) {
  const monthlyData = new Map<string, number>();
  
  for (const sub of submissions) {
    const date = new Date(sub.creationTimeSeconds * 1000);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    monthlyData.set(key, (monthlyData.get(key) || 0) + 1);
  }

  return Array.from(monthlyData.entries())
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export function getHourlyActivity(submissions: CFSubmission[]) {
  const hourlyData = new Array(24).fill(0);
  
  for (const sub of submissions) {
    const hour = new Date(sub.creationTimeSeconds * 1000).getHours();
    hourlyData[hour]++;
  }

  return hourlyData.map((count, hour) => ({ hour, count }));
}

export function getRatingProgress(ratingHistory: Array<{ newRating: number; ratingUpdateTimeSeconds: number }>) {
  return ratingHistory.map(entry => ({
    rating: entry.newRating,
    date: entry.ratingUpdateTimeSeconds * 1000,
  }));
}

export function calculateAverageRating(ratingHistory: Array<{ newRating: number }>): number {
  if (!ratingHistory.length) return 0;
  const sum = ratingHistory.reduce((acc, curr) => acc + curr.newRating, 0);
  return Math.round(sum / ratingHistory.length);
}

export function getMaxRatingGain(ratingHistory: Array<{ oldRating: number; newRating: number }>): number {
  let maxGain = 0;
  for (const entry of ratingHistory) {
    const gain = entry.newRating - entry.oldRating;
    if (gain > maxGain) maxGain = gain;
  }
  return maxGain;
}

export function getContestPerformance(ratingHistory: Array<{ contestName: string; oldRating: number; newRating: number; rank: number }>) {
  return ratingHistory.map(entry => ({
    contest: entry.contestName,
    rank: entry.rank,
    ratingChange: entry.newRating - entry.oldRating,
    newRating: entry.newRating,
  }));
}

const DAY_SECONDS = 86_400;
const MAX_ACTIVE_DAY_RANGE = 400;

function utcDayKey(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function utcMonthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Share of attempted problems that were solved, as a percentage. */
export function getSolveRate(solved: number, attempted: number): number {
  return Number.isFinite(attempted) && attempted > 0 ? (solved / attempted) * 100 : 0;
}

/** Tag strength over distinct problems: retrying one problem is not another attempt. */
export function getTagStrength(submissions: CFSubmission[]): { tag: string; solved: number; attempted: number; solveRate: number }[] {
  const attemptedByTag = new Map<string, Set<string>>();
  const solvedByTag = new Map<string, Set<string>>();

  for (const sub of submissions) {
    const problemKey = `${sub.problem.contestId}-${sub.problem.index}`;
    for (const tag of sub.problem.tags) {
      const attempted = attemptedByTag.get(tag) ?? new Set<string>();
      attempted.add(problemKey);
      attemptedByTag.set(tag, attempted);

      if (sub.verdict === 'OK') {
        const solved = solvedByTag.get(tag) ?? new Set<string>();
        solved.add(problemKey);
        solvedByTag.set(tag, solved);
      }
    }
  }

  return Array.from(attemptedByTag.entries())
    .map(([tag, attempted]) => {
      const solved = solvedByTag.get(tag)?.size ?? 0;
      return { tag, solved, attempted: attempted.size, solveRate: getSolveRate(solved, attempted.size) };
    })
    .sort((a, b) => b.solved - a.solved || a.tag.localeCompare(b.tag));
}

function trailingMonthKeys(months: number): string[] {
  const now = new Date();
  const keys: string[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    keys.push(utcMonthKey(date));
  }
  return keys;
}

/** The trailing `months` calendar months ending with the current month, zero filled, oldest first. */
export function getMonthlyActivitySeries(submissions: CFSubmission[], months = 12): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const sub of submissions) {
    const label = utcMonthKey(new Date(sub.creationTimeSeconds * 1000));
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return trailingMonthKeys(months).map((label) => ({ label, value: counts.get(label) ?? 0 }));
}

/** Distinct problems attempted per month over the trailing window, zero filled, oldest first. */
export function getDistinctProblemsPerMonthSeries(submissions: readonly CFSubmission[], months = 12): number[] {
  const problemsByMonth = new Map<string, Set<string>>();
  for (const sub of submissions) {
    const label = utcMonthKey(new Date(sub.creationTimeSeconds * 1000));
    const problems = problemsByMonth.get(label) ?? new Set<string>();
    problems.add(`${sub.problem.contestId}-${sub.problem.index}`);
    problemsByMonth.set(label, problems);
  }

  return trailingMonthKeys(months).map((label) => problemsByMonth.get(label)?.size ?? 0);
}

/** Submissions per calendar year with activity, oldest first; empty without heatmap data. */
export function getSubmissionsPerYearSeries(heatmapData: Record<string, number>): number[] {
  const countsByYear = new Map<string, number>();
  for (const [date, count] of Object.entries(heatmapData)) {
    const year = date.slice(0, 4);
    countsByYear.set(year, (countsByYear.get(year) ?? 0) + count);
  }

  return Array.from(countsByYear.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, count]) => count);
}

/** Every UTC calendar day in the inclusive range, zero filled, oldest first; clamped to 400 days. */
export function getActiveDayCounts(submissions: CFSubmission[], fromTimestamp: number, toTimestamp: number): { date: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const sub of submissions) {
    const day = utcDayKey(sub.creationTimeSeconds);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const last = Math.floor(Math.max(fromTimestamp, toTimestamp) / DAY_SECONDS) * DAY_SECONDS;
  const first = Math.floor(Math.min(fromTimestamp, toTimestamp) / DAY_SECONDS) * DAY_SECONDS;
  const oldest = Math.max(first, last - (MAX_ACTIVE_DAY_RANGE - 1) * DAY_SECONDS);

  const days: { date: string; count: number }[] = [];
  for (let time = oldest; time <= last; time += DAY_SECONDS) {
    const day = utcDayKey(time);
    days.push({ date: day, count: counts.get(day) ?? 0 });
  }
  return days;
}

/** The most recent submission time in UNIX seconds, or null without submissions. */
export function getLastSubmissionAt(submissions: CFSubmission[]): number | null {
  if (submissions.length === 0) return null;
  return submissions.reduce(
    (latest, sub) => Math.max(latest, sub.creationTimeSeconds),
    Number.NEGATIVE_INFINITY,
  );
}

/** How many rated contests the user took part in, per calendar year. */
export function getContestsPerYear(ratingHistory: readonly CFRatingChange[]): { year: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const entry of ratingHistory) {
    const year = new Date(entry.ratingUpdateTimeSeconds * 1000).getUTCFullYear();
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year - b.year);
}
