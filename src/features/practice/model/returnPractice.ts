import { dueReviews, reviewKey, type ReviewCard } from '@/features/practice/model/reviewScheduler';
import type { DailyPlan, TrainingState } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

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
