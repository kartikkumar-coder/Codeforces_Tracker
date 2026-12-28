import {
  formatDate,
  formatTimeAgo,
  type CFProblemStats,
  type CFSubmission,
  type CFUser,
} from '@/shared/types';
import type { MetricSpec } from '@/shared/types/metrics';
import type { ContestDelta } from '@/shared/lib/ratingDeltas';
import {
  getActiveDayCounts,
  getContestsPerYear,
  getDistinctProblemsPerMonthSeries,
  getLanguageStats,
  getLastSubmissionAt,
  getMonthlyActivitySeries,
  getSolveRate,
  getSubmissionsPerYearSeries,
  getTagStrength,
  getVerdictStats,
} from '@/features/analytics/model/stats';
import type { RatingInsights } from '@/features/analytics/model/ratingInsights';

const DAY_SECONDS = 86_400;
const ACTIVE_DAY_WINDOW = 90;
const TRAILING_MONTHS = 12;

export interface StandingMetricsInput {
  readonly user: CFUser;
  readonly stats: CFProblemStats | null;
  readonly insights: RatingInsights;
  readonly deltas: readonly ContestDelta[];
}

export interface SolvingMetricsInput {
  readonly stats: CFProblemStats;
  readonly submissions: readonly CFSubmission[];
}

export interface ConsistencyMetricsInput {
  readonly stats: CFProblemStats;
  readonly submissions: readonly CFSubmission[];
  readonly deltas: readonly ContestDelta[];
  readonly insights: RatingInsights;
}

function deltaTone(value: number): 'positive' | 'negative' | 'neutral' {
  if (value > 0) return 'positive';
  if (value < 0) return 'negative';
  return 'neutral';
}

function signedNumber(value: number, render: (value: number) => string): string {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : ''}${render(value)}`;
}

export function buildStandingMetrics(input: StandingMetricsInput): readonly MetricSpec[] {
  const { user, stats, insights, deltas } = input;
  const changes = deltas.filter((delta) => delta.source !== 'unknown').map((delta) => delta.change);
  const registrationYear = new Date(user.registrationTimeSeconds * 1000).getUTCFullYear();
  const firstContestYear =
    deltas.length > 0 ? new Date(deltas[0].timestamp * 1000).getUTCFullYear() : registrationYear;
  const submissionsPerYear = stats ? getSubmissionsPerYearSeries(stats.heatmapData) : [];

  return [
    {
      id: 'max-rating', label: 'Max rating', value: user.maxRating,
      unit: 'rating', baseline: 'personal best', encoding: 'reference',
      reference: {
        value: Math.min(Math.max(user.maxRating ?? 0, 0), 3000),
        max: 3000, tone: 'primary',
        label: 'Best rating against the Legendary Grandmaster threshold',
      },
    },
    {
      id: 'rated-contests', label: 'Rated contests', value: insights.totalContests,
      unit: 'contests', baseline: `since ${firstContestYear}`, encoding: 'spark',
      spark: { points: changes, tone: 'primary', label: 'Change per contest', baseline: 0 },
    },
    {
      id: 'avg-rating-change', label: 'Average rating change', value: insights.avgRatingChange,
      unit: 'rating per contest', baseline: `mean over ${insights.changeCount.toLocaleString()} contests with a known change`,
      encoding: 'delta',
      format: (value) => signedNumber(value, (current) => current.toFixed(1)),
      delta: { value: insights.avgRatingChange, tone: deltaTone(insights.avgRatingChange) },
    },
    {
      id: 'best-single-gain', label: 'Best single gain', value: insights.bestGain,
      unit: 'rating', baseline: insights.bestGainContest.length > 0 ? `in ${insights.bestGainContest}` : 'no rated contest yet',
      encoding: 'delta',
      format: (value) => signedNumber(value, (current) => String(Math.round(current))),
      delta: { value: insights.bestGain, tone: deltaTone(insights.bestGain) },
    },
    {
      id: 'worst-single-drop', label: 'Worst single drop', value: insights.worstDrop,
      unit: 'rating', baseline: insights.worstDropContest.length > 0 ? `in ${insights.worstDropContest}` : 'no rated contest yet',
      encoding: 'delta',
      format: (value) => signedNumber(value, (current) => String(Math.round(current))),
      delta: { value: insights.worstDrop, tone: deltaTone(insights.worstDrop) },
    },
    {
      id: 'rating-volatility', label: 'Rating volatility', value: insights.volatility,
      unit: 'rating points', baseline: 'standard deviation of per-contest change', encoding: 'spark',
      format: (value) => value.toFixed(1),
      spark: { points: changes, tone: 'neutral', label: 'Per-contest change', baseline: 0 },
    },
    {
      id: 'win-rate', label: 'Rating-gain rate', value: insights.winRate, unit: '%',
      baseline: `${insights.contestsWithGain.toLocaleString()} of ${insights.changeCount.toLocaleString()} contests gained rating`,
      encoding: 'meter',
      format: (value) => insights.changeCount > 0 ? value.toFixed(1) : '—',
      ...(insights.changeCount > 0 ? { meter: {
        value: insights.winRate, max: 100, tone: 'primary', label: 'Contests with a rating gain',
        reference: { value: 50, label: '50% benchmark' },
      } as const } : {}),
    },
    {
      id: 'years-active', label: 'Rated history span', value: insights.yearsActive,
      unit: 'years', baseline: insights.totalContests === 0 ? 'no rated contests yet' : `${insights.daysActive.toLocaleString()} days from first to latest rated contest`,
      encoding: 'spark', format: (value) => value.toFixed(1),
      ...(stats && { spark: { points: submissionsPerYear, tone: 'primary', label: 'Submissions per year' } }),
    },
  ];
}

export function buildSolvingMetrics(input: SolvingMetricsInput): {
  metrics: readonly MetricSpec[];
  tags: readonly { tag: string; solved: number; attempted: number; solveRate: number }[];
  languages: readonly { language: string; count: number; accepted: number; successRate: number }[];
  verdicts: readonly { verdict: string; count: number }[];
  ratingBands: Record<number, number>;
} {
  const { stats, submissions } = input;
  const solved = stats.solvedCount;
  const attempted = stats.attemptedCount;
  const solveRate = getSolveRate(solved, attempted);
  const submissionList = [...submissions];
  const attemptedPerMonth = getDistinctProblemsPerMonthSeries(submissionList, TRAILING_MONTHS);

  return {
    metrics: [
      {
        id: 'problems-solved', label: 'Problems solved', value: solved, unit: 'problems',
        baseline: `of ${attempted.toLocaleString()} attempted`, encoding: 'meter',
        meter: { value: solved, max: Math.max(attempted, 1), tone: 'success', label: 'Solved of attempted problems' },
      },
      {
        id: 'problems-attempted', label: 'Problems attempted', value: attempted,
        unit: 'problems', baseline: 'distinct problems attempted', encoding: 'spark',
        spark: { points: attemptedPerMonth, tone: 'neutral', label: 'Problems attempted per month' },
      },
      {
        id: 'solve-rate', label: 'Solve rate', value: solveRate, unit: '%',
        baseline: 'solved of attempted', encoding: 'meter',
          format: (value) => value.toFixed(1),
        meter: {
          value: solveRate, max: 100,
          tone: solveRate >= 50 ? 'success' : solveRate >= 30 ? 'warning' : 'destructive',
          label: 'Share of attempted problems solved', reference: { value: 50, label: '50%' },
        },
      },
    ],
    tags: getTagStrength(submissionList),
    languages: getLanguageStats(submissionList),
    verdicts: getVerdictStats(submissionList),
    ratingBands: stats.ratingDistribution,
  };
}

export function buildConsistencyMetrics(input: ConsistencyMetricsInput): {
  metrics: readonly MetricSpec[];
  activeDays: readonly { date: string; count: number }[];
  monthly: readonly { label: string; value: number }[];
  contestsPerYear: readonly { year: number; count: number }[];
  lastActivity: number | null;
} {
  const { stats, submissions, deltas } = input;
  const submissionList = [...submissions];
  const nowSeconds = Math.floor(Date.now() / 1000);
  const activeDays = getActiveDayCounts(
    submissionList,
    nowSeconds - ACTIVE_DAY_WINDOW * DAY_SECONDS,
    nowSeconds,
  );
  const monthly = getMonthlyActivitySeries(submissionList, TRAILING_MONTHS);
  const contestsPerYear = getContestsPerYear(
    deltas.map((delta) => ({ ...delta, handle: '', rank: 0, ratingUpdateTimeSeconds: delta.timestamp })),
  );
  const lastActivity = getLastSubmissionAt(submissionList);

  const activeDayCount = activeDays.filter((day) => day.count > 0).length;
  const firstSubmissionAt = submissionList.reduce(
    (earliest, sub) => Math.min(earliest, sub.creationTimeSeconds),
    Number.POSITIVE_INFINITY,
  );
  const monthlyTotal = monthly.reduce((total, month) => total + month.value, 0);
  const perMonth = monthly.length > 0 ? monthlyTotal / monthly.length : 0;
  const totalContests = contestsPerYear.reduce((total, year) => total + year.count, 0);
  const contestsPerYearAvg = contestsPerYear.length > 0 ? totalContests / contestsPerYear.length : 0;
  const daysSinceLastSubmission =
    lastActivity === null ? 0 : Math.max(0, Math.floor((nowSeconds - lastActivity) / DAY_SECONDS));

  return {
    metrics: [
      {
        id: 'current-streak', label: 'Current streak', value: stats.streakData.currentStreak,
        unit: 'days', baseline: `best ${stats.streakData.maxStreak} days`, encoding: 'reference',
        reference: {
          value: stats.streakData.currentStreak,
          max: Math.max(stats.streakData.maxStreak, 1), tone: 'primary',
          label: 'Current streak against your best',
        },
      },
      {
        id: 'best-streak', label: 'Best streak', value: stats.streakData.maxStreak,
        unit: 'days', baseline: 'personal best', encoding: 'reference',
        reference: {
          value: stats.streakData.maxStreak, max: 30, tone: 'success',
          label: 'Best streak, against a 30-day month',
        },
      },
      {
        id: 'last-submission', label: 'Last submission', value: lastActivity ?? 0, unit: 'ago',
        baseline: lastActivity === null ? 'no submissions yet' : `last submission ${formatDate(lastActivity)}`,
        encoding: 'reference',
        format: (value) => (value > 0 ? formatTimeAgo(value).replace(/\s+ago$/, '') : 'never'),
        reference: {
          value: daysSinceLastSubmission, max: 90,
          tone: daysSinceLastSubmission > 30 ? 'warning' : 'primary',
          label: 'Days since the last submission, within a 90-day window',
        },
      },
      {
        id: 'active-days-90', label: 'Active days (90)', value: activeDayCount, unit: 'days',
        baseline: `${Math.round((activeDayCount / ACTIVE_DAY_WINDOW) * 100)}% of the last 90 days`,
        encoding: 'meter',
        meter: { value: activeDayCount, max: ACTIVE_DAY_WINDOW, tone: 'primary', label: 'Days with at least one submission' },
      },
      {
        id: 'total-submissions', label: 'Total submissions', value: submissionList.length,
        unit: 'submissions', baseline: submissionList.length > 0 ? `since ${formatDate(firstSubmissionAt)}` : 'no submissions yet',
        encoding: 'spark',
        spark: { points: monthly.map((month) => month.value), tone: 'primary', label: 'Submissions per month' },
      },
      {
        id: 'submissions-per-month', label: 'Submissions per month', value: perMonth,
        unit: 'submissions', baseline: 'trailing 12 calendar months', encoding: 'reference',
        format: (value) => value.toFixed(1),
        reference: {
          value: perMonth, max: Math.max(...monthly.map((month) => month.value), 1),
          tone: 'primary', label: 'Submissions per month, against your busiest month',
        },
      },
      {
        id: 'contests-per-year', label: 'Contests per year', value: contestsPerYearAvg,
        unit: 'contests', baseline: `${contestsPerYearAvg.toFixed(1)} per year average`, encoding: 'reference',
        format: (value) => value.toFixed(1),
        reference: {
          value: contestsPerYearAvg, max: Math.max(...contestsPerYear.map((year) => year.count), 1),
          tone: 'primary', label: 'Contests per year, against your busiest year',
        },
      },
    ],
    activeDays,
    monthly,
    contestsPerYear,
    lastActivity,
  };
}
