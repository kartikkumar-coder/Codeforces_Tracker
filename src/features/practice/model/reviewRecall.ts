import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { matchesTopic } from '@/features/practice/model/learning';
import { reviewKey, type ReviewCard, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import { STUDY_REASONING } from '@/features/practice/study/reasoning';
import type { CFProblem, CFSubmission } from '@/shared/types';

/** Reuse the curated reasoning checks without recording quiz results as judged solves. */
export function reviewRecall(card: ReviewCard) {
  const level = card.stage <= 0 ? 'foundation' : card.stage === 1 ? 'developing' : card.stage === 2 ? 'proficient' : 'advanced';
  return STUDY_REASONING[card.topicId]?.checks[level] ?? null;
}

/** Choose a different, similarly rated problem with the same technique. */
export function reviewFollowUp(card: ReviewCard, problems: readonly CFProblem[], submissions: readonly CFSubmission[] | null): ReviewProblem | null {
  const topic = PRACTICE_TOPICS.find(item => item.id === card.topicId);
  if (!topic) return null;
  const excluded = new Set([reviewKey(card.problem)]);
  for (const s of submissions ?? []) {
    if (s.verdict === 'OK') excluded.add(reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index }));
  }
  const target = card.problem.rating ?? topic.minimumRating;
  let best: (ReviewProblem & { rating: number }) | null = null;
  for (const p of problems) {
    const key = reviewKey({ contestId: p.contestId ?? 0, index: p.index });
    if (!key || excluded.has(key) || p.type !== 'PROGRAMMING' || typeof p.rating !== 'number' || !Number.isFinite(p.rating)
      || p.rating < topic.minimumRating || Math.abs(p.rating - target) > 300 || !matchesTopic(p, topic)) continue;
    if (!best || Math.abs(p.rating - target) < Math.abs(best.rating - target)
      || (Math.abs(p.rating - target) === Math.abs(best.rating - target) && key.localeCompare(reviewKey(best)) < 0)) {
      best = { contestId: p.contestId!, index: p.index, name: p.name, rating: p.rating };
    }
  }
  return best;
}
