export interface ReviewProblem {
  contestId: number;
  index: string;
  name: string;
  rating?: number;
}
export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';
export type ReviewSource = 'accepted' | 'self-reported' | 'manual';
export interface ReviewCard {
  problem: ReviewProblem;
  topicId: string;
  source: ReviewSource;
  stage: number;
  dueAt: number;
  lastReviewedAt: number | null;
  revision: number;
}
const INTERVAL_DAYS = [1, 3, 7, 14, 30, 60, 90] as const;
const DAY_MS = 86_400_000;
export function reviewKey(problem: Pick<ReviewProblem, 'contestId' | 'index'>): string {
  return Number.isSafeInteger(problem.contestId) && problem.contestId > 0 && /^[A-Z][0-9]{0,2}$/.test(problem.index)
    ? String(problem.contestId) + '/' + problem.index : '';
}
export function reviewProblem(problem: ReviewProblem): ReviewProblem {
  return { contestId: problem.contestId, index: problem.index, name: problem.name.slice(0, 200) || reviewKey(problem),
    ...(problem.rating !== undefined && Number.isFinite(problem.rating) && problem.rating >= 0 && problem.rating <= 10000
      ? { rating: problem.rating } : {}) };
}
export function createReview(problem: ReviewProblem, topicId: string, source: ReviewSource, now: number): ReviewCard {
  return { problem: reviewProblem(problem), topicId, source, stage: 0, dueAt: now + DAY_MS, lastReviewedAt: null, revision: 0 };
}
export function gradeReview(card: ReviewCard, grade: ReviewGrade, now: number, expectedRevision: number): ReviewCard {
  if (card.revision !== expectedRevision) return card;
  const stage = grade === 'again' ? 0 : grade === 'hard' ? card.stage
    : Math.min(INTERVAL_DAYS.length - 1, card.stage + (grade === 'easy' ? 2 : 1));
  return { ...card, stage, dueAt: now + INTERVAL_DAYS[stage] * DAY_MS, lastReviewedAt: now, revision: card.revision + 1 };
}
export function dueReviews(cards: readonly ReviewCard[], now: number): ReviewCard[] {
  return cards.filter(card => card.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt || reviewKey(a.problem).localeCompare(reviewKey(b.problem)));
}
