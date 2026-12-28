import { dueReviews, reviewKey, type ReviewCard, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import type { DailyPlan, TrainingState } from '@/features/practice/model/trainingStore';
import type { CFProblem, CFSubmission } from '@/shared/types';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { matchesTopic, type PracticeRecord } from '@/features/practice/model/learning';
import { masteryBand, masteryTarget, type MasteryLevel } from '@/features/practice/model/mastery';

export type ReturnReviewOrder = 'oldest' | 'topic';

/** Compare local calendar dates without assuming every local day has 24 hours. */
export function localDayDistance(earlier: number, later: number): number {
  const ordinal = (time: number) => {
    const date = new Date(time);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  };
  return ordinal(later) - ordinal(earlier);
}

/** Only recorded activity counts. A future due date or an imported card is not activity. */
export function lastPracticeActivity(state: TrainingState, submissions: readonly CFSubmission[] | null, now: number): number | null {
  const candidates = [state.plan?.createdAt, ...state.cards.map(card => card.lastReviewedAt),
    ...state.journal.map(entry => entry.updatedAt), ...(state.reviewHistory?.events.map(event => event.reviewedAt) ?? []),
    ...(submissions?.map(submission => submission.creationTimeSeconds * 1000) ?? [])];
  let latest: number | null = null;
  for (const time of candidates) {
    if (typeof time === 'number' && Number.isSafeInteger(time) && time >= 0 && time <= now
      && (latest === null || time > latest)) latest = time;
  }
  return latest;
}

export function returnReview(cards: readonly ReviewCard[], now: number, topicId: string, order: ReturnReviewOrder): ReviewCard | null {
  const due = dueReviews(cards, now).filter(card => !!reviewKey(card.problem));
  if (order === 'topic') return due.find(card => card.topicId === topicId) ?? due[0] ?? null;
  return due[0] ?? null;
}

/** Reuse an unfinished planned problem without rebuilding or modifying the plan. */
export function returnPracticeTask(plan: DailyPlan, completed: readonly string[]) {
  return plan.tasks.find(task => (task.kind === 'practice' || task.kind === 'stretch') && task.problem
    && !!reviewKey(task.problem) && !completed.includes(task.id)) ?? null;
}

export interface CompletionContinuation {
  problem: ReviewProblem;
  topicId: string;
  level: MasteryLevel;
  target: number;
}

/** Suggest an additional problem for the saved plan without changing its checklist. */
export function completionContinuation(plan: DailyPlan, completed: readonly string[], problems: readonly CFProblem[],
  submissions: readonly CFSubmission[], queued: readonly (Pick<CFProblem, 'contestId' | 'index'> & { solved?: boolean })[],
  records: readonly PracticeRecord[]): CompletionContinuation | null {
  if (!plan.tasks.length || !plan.tasks.every(task => completed.includes(task.id))) return null;
  const topic = PRACTICE_TOPICS.find(item => item.id === plan.topicId);
  if (!topic) return null;
  const target = masteryTarget(topic, plan.level, plan.effectiveTarget ?? plan.target);
  const excluded = new Set(plan.tasks.flatMap(task => task.problem ? [reviewKey(task.problem)] : []));
  const attempted = new Set<string>();
  const saved = new Set<string>();
  for (const submission of submissions) {
    const contestId = submission.contestId ?? submission.problem.contestId;
    const key = contestId === undefined ? '' : reviewKey({ contestId, index: submission.problem.index });
    if (!key) continue;
    attempted.add(key);
    if (submission.verdict === 'OK') excluded.add(key);
  }
  for (const item of queued) {
    if (item.contestId === undefined) continue;
    const key = reviewKey({ contestId: item.contestId, index: item.index });
    if (!key) continue;
    saved.add(key);
    // A synced queue can know about a solve outside the loaded submission page.
    if (item.solved) excluded.add(key);
  }
  for (const record of records) {
    if (Number.isFinite(record.rating)) excluded.add(reviewKey(record));
  }

  let best: { problem: CFProblem & { contestId: number; rating: number }; priority: number } | null = null;
  for (const problem of problems) {
    const { contestId, rating } = problem;
    if (problem.type !== 'PROGRAMMING' || contestId === undefined || rating === undefined || !Number.isFinite(rating)
      || rating < topic.minimumRating || masteryBand(topic, rating) !== plan.level || !matchesTopic(problem, topic)) continue;
    const key = reviewKey({ contestId, index: problem.index });
    if (!key || excluded.has(key)) continue;
    // Resume saved or attempted work first, then choose the closest rating in
    // each group. The daily planner's warm-up order does not apply here.
    const priority = saved.has(key) ? 0 : attempted.has(key) ? 1 : 2;
    if (!best || priority < best.priority || (priority === best.priority && (
      Math.abs(rating - target) - Math.abs(best.problem.rating - target)
      || (problem.tags?.length ?? 0) - (best.problem.tags?.length ?? 0)
      || contestId - best.problem.contestId || problem.index.localeCompare(best.problem.index, undefined, { numeric: true })
    ) < 0)) best = { problem: { ...problem, contestId, rating }, priority };
  }
  return best ? { problem: best.problem, topicId: topic.id, level: plan.level, target } : null;
}
