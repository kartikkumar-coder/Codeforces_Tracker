import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import { submissionProblemKey } from '@/shared/lib/problemIdentity';
import type { CFProblem, CFSubmission } from '@/shared/types';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

const CATALOG_TAGS = [...new Set(PRACTICE_TOPICS.flatMap(topic => [...topic.tags]))];

/** Read a consistent public catalog snapshot near the learner's target. */
export async function fetchContestCatalog(target: number, signal: AbortSignal): Promise<{ problems: CFProblem[]; stale: boolean }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const problems: CFProblem[] = [];
    let offset = 0;
    let version: string | undefined;
    let stale = false;
    try {
      for (let page = 0; page < 1000; page++) {
        const result = await cfApi.getPracticeCatalogPage({
          tags: CATALOG_TAGS, curated: [], excluded: [], minimumRating: Math.max(800, target - 200),
          maximumRating: Math.min(10000, target + 200),
          offset, limit: 2000, ...(version ? { version } : {}),
        }, signal);
        if (!result.version || (version && version !== result.version)) throw new ApiError({ kind: 'invalid', message: 'Catalog changed.', status: 409 });
        version = result.version;
        stale ||= !!result.stale;
        problems.push(...result.problems);
        if (result.nextOffset === null) return { problems, stale };
        if (!Number.isSafeInteger(result.nextOffset) || result.nextOffset <= offset) throw new Error('Invalid catalog cursor.');
        offset = result.nextOffset;
      }
      throw new Error('Catalog exceeded the page limit.');
    } catch (error) {
      if (attempt === 0 && !signal.aborted && error instanceof ApiError && error.status === 409) continue;
      throw error;
    }
  }
  throw new Error('Catalog unavailable.');
}

/** Rank distinct, unsolved problems without changing the learner's target. */
export function selectContestRecommendations(
  problems: readonly CFProblem[], target: number, submissions: readonly CFSubmission[], queued: ReadonlySet<string>,
): CFProblem[] {
  const solved = new Set<string>();
  const tags = new Map<string, Set<string>>();
  for (const submission of submissions) {
    if (submission.verdict !== 'OK') continue;
    const identity = submissionProblemKey(submission);
    if (!identity) continue;
    solved.add(identity);
    for (const tag of submission.problem.tags) {
      const keys = tags.get(tag) ?? new Set<string>();
      keys.add(identity);
      tags.set(tag, keys);
    }
  }
  const score = (problem: CFProblem) => Math.max(0, ...problem.tags.map(tag => tags.get(tag)?.size ?? 0));
  const unique = new Map<string, CFProblem>();
  for (const problem of problems) {
    if (!problem.contestId || !problem.rating || problem.rating < Math.max(800, target - 200) || problem.rating > target + 200) continue;
    const key = problem.contestId + '-' + problem.index;
    if (!solved.has(key) && !queued.has(key)) unique.set(key, problem);
  }
  return [...unique.values()].sort((a, b) =>
    Math.abs((a.rating ?? target) - target) - Math.abs((b.rating ?? target) - target)
    || score(b) - score(a) || (a.contestId ?? 0) - (b.contestId ?? 0) || a.index.localeCompare(b.index)
  ).slice(0, 3);
}
