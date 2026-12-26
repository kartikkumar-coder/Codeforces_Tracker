import { describe, expect, it } from 'vitest';
import {
  buildConsistencyMetrics,
  buildSolvingMetrics,
  buildStandingMetrics,
} from '@/features/analytics/model/overviewMetrics';
import { computeRatingInsights } from '@/features/analytics/model/ratingInsights';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import type {
  CFRatingChange,
  CFProblemStats,
  CFSubmission,
  CFUser,
} from '@/shared/types';

const FIRST_CONTEST = 1_600_000_000;

const VALID_ENCODINGS = ['meter', 'stacked', 'delta', 'spark', 'reference'];

const user: CFUser = {
  handle: 'tourist',
  contribution: 0,
  rank: 'Master',
  rating: 2150,
  maxRank: 'International Master',
  maxRating: 2400,
  lastOnlineTimeSeconds: FIRST_CONTEST,
  registrationTimeSeconds: FIRST_CONTEST - 400 * 86_400,
  friendOfCount: 0,
  avatar: '',
};

const stats: CFProblemStats = {
  solvedCount: 2,
  attemptedCount: 3,
  ratingDistribution: { 1200: 1, 1600: 1 },
  tagDistribution: { math: 1, greedy: 1 },
  languageDistribution: { 'GNU C++17': 4 },
  verdictDistribution: { OK: 2, WRONG_ANSWER: 2 },
  heatmapData: {},
  streakData: { currentStreak: 2, maxStreak: 5, lastSubmissionDate: '2020-09-15' },
};

interface SubmissionFixture {
  readonly id: number;
  readonly contestId: number;
  readonly index: string;
  readonly tags: readonly string[];
  readonly verdict: string;
  readonly at: number;
}

function submissionOf(fixture: SubmissionFixture): CFSubmission {
  return {
    id: fixture.id,
    contestId: fixture.contestId,
    creationTimeSeconds: fixture.at,
    relativeTimeSeconds: 0,
    problem: {
      contestId: fixture.contestId,
      index: fixture.index,
      name: `Problem ${fixture.index}`,
      type: 'PROGRAMMING',
      rating: 1200,
      tags: [...fixture.tags],
    },
    author: { contestId: fixture.contestId, members: [{ handle: 'tourist' }] },
    programmingLanguage: 'GNU C++17',
    verdict: fixture.verdict,
    testset: 'TESTSET',
    passedTestCount: 1,
    timeConsumedMillis: 12,
    memoryConsumedBytes: 1024,
  };
}

const submissions: CFSubmission[] = [
  submissionOf({ id: 1, contestId: 1, index: 'A', tags: ['math'], verdict: 'WRONG_ANSWER', at: FIRST_CONTEST }),
  submissionOf({ id: 2, contestId: 1, index: 'A', tags: ['math'], verdict: 'OK', at: FIRST_CONTEST + 600 }),
  submissionOf({ id: 3, contestId: 2, index: 'B', tags: ['greedy'], verdict: 'OK', at: FIRST_CONTEST + 86_400 }),
  submissionOf({ id: 4, contestId: 3, index: 'C', tags: ['dp'], verdict: 'WRONG_ANSWER', at: FIRST_CONTEST + 2 * 86_400 }),
];

const history: CFRatingChange[] = [
  {
    contestId: 1,
    contestName: 'Contest 1',
    handle: 'tourist',
    rank: 120,
    ratingUpdateTimeSeconds: FIRST_CONTEST,
    oldRating: 2000,
    newRating: 2050,
  },
  {
    contestId: 2,
    contestName: 'Contest 2',
    handle: 'tourist',
    rank: 90,
    ratingUpdateTimeSeconds: FIRST_CONTEST + 86_400,
    oldRating: 2050,
    newRating: 2100,
  },
  {
    contestId: 3,
    contestName: 'Contest 3',
    handle: 'tourist',
    rank: 80,
    ratingUpdateTimeSeconds: FIRST_CONTEST + 2 * 86_400,
    oldRating: 2150,
    newRating: 2200,
  },
];

const deltas = computeContestDeltas(history);
const insights = computeRatingInsights(history);

function buildAll() {
  const standing = buildStandingMetrics({ user, stats, insights, deltas });
  const solving = buildSolvingMetrics({ stats, submissions });
  const consistency = buildConsistencyMetrics({ stats, submissions, deltas, insights });
  return { standing, solving, consistency };
}

function allMetrics() {
  const { standing, solving, consistency } = buildAll();
  return [...standing, ...solving.metrics, ...consistency.metrics];
}

describe('overview metric builders', () => {
  it('labels every metric with a label, a baseline and a supported encoding', () => {
    const metrics = allMetrics();

    expect(metrics.length).toBeGreaterThan(0);
    for (const metric of metrics) {
      expect(metric.id.length).toBeGreaterThan(0);
      expect(metric.label.trim().length).toBeGreaterThan(0);
      expect(metric.baseline.trim().length).toBeGreaterThan(0);
      expect(VALID_ENCODINGS).toContain(metric.encoding);
      expect(metric.unit.trim().length).toBeGreaterThan(0);
    }
  });

  it('gives every metric the payload its encoding needs, so none renders bare', () => {
    const metrics = allMetrics();

    for (const metric of metrics) {
      if (metric.encoding === 'meter' || metric.encoding === 'stacked') {
        expect(metric.meter).toBeDefined();
        expect(metric.meter?.max).toBeGreaterThan(0);
      }
      if (metric.encoding === 'reference') {
        expect(metric.reference).toBeDefined();
        expect(metric.reference?.max).toBeGreaterThan(0);
        expect(metric.reference?.label.trim().length ?? 0).toBeGreaterThan(0);
      }
      if (metric.encoding === 'delta') {
        expect(metric.delta).toBeDefined();
      }
      if (metric.encoding === 'spark') {
        expect(metric.spark).toBeDefined();
        expect(metric.spark?.label.trim().length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it('writes baselines as human text, never raw floats or unseparated thousands', () => {
    for (const metric of allMetrics()) {
      expect(metric.baseline).not.toMatch(/\d\.\d{3,}/);
      expect(metric.baseline).not.toMatch(
        /\b\d{4,}\s+(days|contests|attempted|submissions|friends|points|problems|rated)\b/
      );
    }
  });

  it('keeps every delta encoding equal to its metric value', () => {
    const deltaMetrics = allMetrics().filter((metric) => metric.encoding === 'delta');

    expect(deltaMetrics.length).toBeGreaterThan(0);
    for (const metric of deltaMetrics) {
      expect(metric.delta).toBeDefined();
      expect(metric.delta?.value).toBe(metric.value);
    }
  });

  it('keeps every meter encoding equal to its metric value over a positive maximum', () => {
    const meterMetrics = allMetrics().filter((metric) => metric.encoding === 'meter');

    expect(meterMetrics.length).toBeGreaterThan(0);
    for (const metric of meterMetrics) {
      expect(metric.meter).toBeDefined();
      expect(metric.meter?.value).toBe(metric.value);
      expect(metric.meter?.max).toBeGreaterThan(0);
    }
  });

  it('reports the solve rate as solved problems over attempted problems', () => {
    const solving = buildSolvingMetrics({ stats, submissions });
    const solveRate = solving.metrics.find((metric) => metric.id === 'solve-rate');

    expect(solveRate?.value).toBe((stats.solvedCount / stats.attemptedCount) * 100);
  });

  it('formats the solve rate to the same precision as its progress label', () => {
    const solving = buildSolvingMetrics({ stats: { ...stats, solvedCount: 3068, attemptedCount: 3175 }, submissions: [] });
    const rate = solving.metrics.find(metric => metric.id === 'solve-rate');
    expect(rate?.format?.(rate.value)).toBe('96.6');
  });

  it('reports a zero solve rate without attempted problems', () => {
    const solving = buildSolvingMetrics({
      stats: { ...stats, solvedCount: 0, attemptedCount: 0 },
      submissions: [],
    });
    const solveRate = solving.metrics.find((metric) => metric.id === 'solve-rate');

    expect(solveRate?.value).toBe(0);
  });

  it('reports the win rate as gained contests over rated contests', () => {
    const standing = buildStandingMetrics({ user, stats, insights, deltas });
    const winRate = standing.find((metric) => metric.id === 'win-rate');

    expect(winRate?.value).toBe((insights.contestsWithGain / insights.changeCount) * 100);
  });

  it('reports a zero win rate without rated contests', () => {
    const standing = buildStandingMetrics({
      user,
      stats,
      insights: computeRatingInsights([]),
      deltas: [],
    });
    const winRate = standing.find((metric) => metric.id === 'win-rate');

    expect(winRate?.value).toBe(0);
  });

  it('keeps the years active metric equal to the insight', () => {
    const standing = buildStandingMetrics({ user, stats, insights, deltas });
    const yearsActive = standing.find((metric) => metric.id === 'years-active');

    expect(yearsActive?.value).toBe(insights.yearsActive);
  });

  it('counts distinct problems per tag in the tag strength series', () => {
    const solving = buildSolvingMetrics({ stats, submissions });
    const math = solving.tags.find((tag) => tag.tag === 'math');

    expect(math?.attempted).toBe(1);
    expect(math?.solved).toBe(1);
  });

  it('counts the first contest with a usable old rating toward the change count', () => {
    expect(insights.totalContests).toBe(history.length);
    expect(insights.changeCount).toBe(history.length);
  });
});
