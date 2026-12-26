import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { reviewKey, type ReviewCard, type ReviewGrade } from '@/features/practice/model/reviewScheduler';

export const REVIEW_HISTORY_LIMIT = 1000;
const topics = new Set(PRACTICE_TOPICS.map(t => t.id));
const grades = new Set<ReviewGrade>(['again', 'hard', 'good', 'easy']);
const time = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 8_640_000_000_000_000;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export interface ReviewEvent { key: string; topicId: string; dueAt: number; reviewedAt: number; grade: ReviewGrade }
export interface ReviewHistory { since: number; events: ReviewEvent[] }

export const reviewCycleKey = (event: Pick<ReviewEvent, 'key' | 'dueAt'>) => event.key + ':' + event.dueAt;

export function parseReviewHistory(value: unknown): ReviewHistory | null {
  if (!object(value) || !time(value.since) || !Array.isArray(value.events) || value.events.length > REVIEW_HISTORY_LIMIT) return null;
  const seen = new Set<string>();
  const events: ReviewEvent[] = [];
  for (const e of value.events as unknown[]) {
    if (!object(e) || typeof e.key !== 'string' || !/^[1-9]\d*\/[A-Z][0-9]{0,2}$/.test(e.key)
      || !Number.isSafeInteger(Number(e.key.split('/')[0])) || typeof e.topicId !== 'string' || !topics.has(e.topicId)
      || !time(e.dueAt) || !time(e.reviewedAt) || typeof e.grade !== 'string' || !grades.has(e.grade as ReviewGrade)) return null;
    const event: ReviewEvent = { key: e.key, topicId: e.topicId, dueAt: e.dueAt, reviewedAt: e.reviewedAt, grade: e.grade as ReviewGrade };
    const key = reviewCycleKey(event);
    if (seen.has(key)) return null;
    seen.add(key); events.push(event);
  }
  return { since: value.since, events };
}

/** Track actual grades only. A scheduled card by itself is not a completed review. */
export function recordReview(history: ReviewHistory | undefined, card: ReviewCard, grade: ReviewGrade, now: number): ReviewHistory {
  const current = history ?? { since: now, events: [] };
  const event: ReviewEvent = { key: reviewKey(card.problem), topicId: card.topicId, dueAt: card.dueAt, reviewedAt: now, grade };
  if (current.events.some(item => reviewCycleKey(item) === reviewCycleKey(event))) return current;
  return boundReviewHistory({ ...current, events: [...current.events, event] });
}

function boundReviewHistory(history: ReviewHistory): ReviewHistory {
  if (history.events.length <= REVIEW_HISTORY_LIMIT) return history;
  const ordered = [...history.events].sort((a, b) => a.reviewedAt - b.reviewedAt || reviewCycleKey(a).localeCompare(reviewCycleKey(b)));
  const removed = ordered.slice(0, ordered.length - REVIEW_HISTORY_LIMIT);
  const since = Math.max(history.since, removed[removed.length - 1].reviewedAt + 1);
  return { since, events: ordered.filter(e => e.reviewedAt >= since).slice(-REVIEW_HISTORY_LIMIT) };
}

export function mergeReviewHistory(a?: ReviewHistory, b?: ReviewHistory): ReviewHistory | undefined {
  if (!a) return b;
  if (!b) return a;
  const events = new Map(b.events.map(e => [reviewCycleKey(e), e]));
  for (const e of a.events) events.set(reviewCycleKey(e), e);
  return boundReviewHistory({ since: Math.min(a.since, b.since), events: [...events.values()] });
}
