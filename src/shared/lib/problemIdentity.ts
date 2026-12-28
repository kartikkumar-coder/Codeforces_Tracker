import type { CFSubmission } from '@/shared/types';

/**
 * Codeforces permits a problem without a contest ID. Keep named problem sets
 * in their own namespace and never merge unidentified problems by index alone.
 */
export function submissionProblemKey(submission: Pick<CFSubmission, 'contestId' | 'problem'>): string | null {
  const { problem } = submission;
  if (!problem.index) return null;
  const validId = (id: number | null | undefined): id is number =>
    typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
  if (validId(problem.contestId)) return `${problem.contestId}-${problem.index}`;
  if (problem.problemsetName?.trim()) {
    return `set:${encodeURIComponent(problem.problemsetName.trim())}:${encodeURIComponent(problem.index)}`;
  }
  if (validId(submission.contestId)) return `${submission.contestId}-${problem.index}`;
  return null;
}
