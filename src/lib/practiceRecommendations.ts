import type { CFProblem, CFSubmission } from '@/types';
import { getTagStrength } from '@/lib/stats';

export interface PracticeRecommendation {
  problem: CFProblem;
  reason: string;
}

const MIN_TAG_ATTEMPTS = 3;
const RECOMMENDATION_LIMIT = 5;

function problemKey(contestId: number | undefined, index: string): string {
  return contestId === undefined ? '' : String(contestId) + '/' + index;
}

/**
 * Choose a small deterministic set of problems that stretches the current
 * rating while giving priority to tags with a low distinct-problem solve rate.
 */
export function recommendPracticeProblems(
  problemset: readonly CFProblem[],
  submissions: readonly CFSubmission[],
  queued: readonly Pick<CFProblem, 'contestId' | 'index'>[],
  targetRating: number
): PracticeRecommendation[] {
  const tagsFor = (problem: CFProblem) => problem.tags ?? [];
  const solved = new Set<string>();
  const attempted = new Set<string>();
  for (const submission of submissions) {
    const key = problemKey(submission.contestId ?? submission.problem.contestId, submission.problem.index);
    if (!key) continue;
    attempted.add(key);
    if (submission.verdict === 'OK') solved.add(key);
  }

  const queuedKeys = new Set(queued.map((problem) => problemKey(problem.contestId, problem.index)));
  const weakTags = getTagStrength([...submissions])
    .filter((tag) => tag.attempted >= MIN_TAG_ATTEMPTS)
    .sort((a, b) => a.solveRate - b.solveRate || b.attempted - a.attempted || a.tag.localeCompare(b.tag))
    .map((tag) => tag.tag);
  const weakTagRank = new Map(weakTags.map((tag, rank) => [tag, rank]));
  const candidates = new Map<string, CFProblem>();

  for (const problem of problemset) {
    if (problem.contestId === undefined || problem.rating === undefined || !Number.isFinite(problem.rating)) continue;
    const key = problemKey(problem.contestId, problem.index);
    if (!key || solved.has(key) || attempted.has(key) || queuedKeys.has(key)) continue;
    candidates.set(key, problem);
  }

  const allCandidates = [...candidates.values()];
  const nearTarget = allCandidates.filter(
    (problem) => Math.abs((problem.rating ?? targetRating) - targetRating) <= 200
  );
  const difficultyPool = nearTarget.length > 0 ? nearTarget : allCandidates;
  const tagMatched = difficultyPool.filter((problem) =>
    tagsFor(problem).some((tag) => weakTagRank.has(tag))
  );
  const pool = tagMatched.length > 0 ? tagMatched : difficultyPool;
  return pool
    .sort((a, b) => {
      const aRank = Math.min(...tagsFor(a).map((tag) => weakTagRank.get(tag) ?? Number.MAX_SAFE_INTEGER));
      const bRank = Math.min(...tagsFor(b).map((tag) => weakTagRank.get(tag) ?? Number.MAX_SAFE_INTEGER));
      return aRank - bRank
        || Math.abs((a.rating ?? targetRating) - targetRating) - Math.abs((b.rating ?? targetRating) - targetRating)
        || (a.contestId ?? 0) - (b.contestId ?? 0)
        || a.index.localeCompare(b.index, undefined, { numeric: true });
    })
    .slice(0, RECOMMENDATION_LIMIT)
    .map((problem) => {
      const matchedTag = tagsFor(problem)
        .filter((tag) => weakTagRank.has(tag))
        .sort((a, b) => (weakTagRank.get(a) ?? 0) - (weakTagRank.get(b) ?? 0))[0];
      return {
        problem,
        reason: matchedTag ? 'Focus: ' + matchedTag : 'Build your baseline',
      };
    });
}
