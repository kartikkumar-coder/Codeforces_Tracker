import type { PracticeTopic } from '@/features/practice/model/curriculum';
import { matchesTopic, type PracticeRecord } from '@/features/practice/model/learning';
import { reviewKey, type ReviewCard } from '@/features/practice/model/reviewScheduler';
import type { CFSubmission } from '@/shared/types';

export interface AdaptiveRecommendation {
  target: number;
  confidence: 'low' | 'medium' | 'high';
  reason: string;
  sampleSize: number;
}

interface AdaptiveInput {
  topic: PracticeTopic;
  baseline: number;
  submissions: readonly CFSubmission[];
  records: readonly PracticeRecord[];
  cards: readonly ReviewCard[];
  now: number;
}

const WINDOW_MS = 30 * 86_400_000;
// Exclude pending verdicts and judge failures, which do not measure learner performance.
const FINAL_VERDICTS = new Set([
  'OK', 'PARTIAL', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR',
  'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'IDLENESS_LIMIT_EXCEEDED', 'CHALLENGED',
]);

function validRating(rating: number | undefined, topic: PracticeTopic): rating is number {
  return rating !== undefined && Number.isFinite(rating) && rating >= topic.minimumRating && rating <= 3500;
}

function normalizedTarget(value: number): number {
  return Math.max(800, Math.min(3500, Math.round((Number.isFinite(value) ? value : 800) / 100) * 100));
}

/** Conservative suggestions based on distinct, recent evidence near the starting target. */
export function getAdaptiveRecommendation({ topic, baseline, submissions, records, cards, now }: AdaptiveInput): AdaptiveRecommendation {
  const center = normalizedTarget(baseline);
  const cutoff = now - WINDOW_MS;
  const comparable = (rating: number) => Math.abs(rating - center) <= 200;
  const outcomes = new Map<string, { accepted: boolean; time: number; id: number }>();

  if (Number.isFinite(now)) {
    for (const submission of submissions) {
      const problem = submission.problem;
      const contestId = submission.contestId ?? problem.contestId ?? 0;
      const key = reviewKey({ contestId, index: problem.index });
      const time = submission.creationTimeSeconds * 1000;
      if (!key || problem.type !== 'PROGRAMMING' || !validRating(problem.rating, topic)
        || !comparable(problem.rating) || !matchesTopic(problem, topic, contestId)
        || !FINAL_VERDICTS.has(submission.verdict) || !Number.isFinite(time) || time < cutoff || time > now) continue;
      const accepted = submission.verdict === 'OK';
      const prior = outcomes.get(key);
      // An accepted solution wins over any later failed retry. Otherwise use the latest final verdict.
      if (!prior || (accepted && !prior.accepted) || (accepted === prior.accepted
        && (time > prior.time || (time === prior.time && submission.id > prior.id)))) {
        outcomes.set(key, { accepted, time, id: submission.id });
      }
    }
  }

  const latestReviews = new Map<string, ReviewCard>();
  for (const card of cards) {
    const key = reviewKey(card.problem);
    if (!key || card.topicId !== topic.id || card.revision <= 0 || card.lastReviewedAt === null
      || !Number.isFinite(now) || !Number.isFinite(card.lastReviewedAt)
      || card.lastReviewedAt < cutoff || card.lastReviewedAt > now
      || !validRating(card.problem.rating, topic) || !comparable(card.problem.rating)) continue;
    const prior = latestReviews.get(key);
    // Prefer the most recently reviewed copy, with a conservative tie break.
    if (!prior || card.lastReviewedAt > (prior.lastReviewedAt ?? -Infinity)
      || (card.lastReviewedAt === prior.lastReviewedAt && (card.revision > prior.revision
        || (card.revision === prior.revision && card.stage < prior.stage)))) latestReviews.set(key, card);
  }
  const shortReviews = new Set([...latestReviews].filter(([, card]) => card.stage === 0).map(([key]) => key));
  // Local practice records have no timestamp. They provide context, never recent success evidence.
  const selfReported = new Set(records.filter(record => record.topicId === topic.id
    && validRating(record.rating, topic) && comparable(record.rating))
    .map(record => reviewKey(record)).filter(key => key && !outcomes.has(key)));

  const count = outcomes.size;
  const accepted = [...outcomes.values()].filter(item => item.accepted).length;
  const rate = count ? accepted / count : 0;
  const confidence = count >= 10 ? 'high' : count >= 5 ? 'medium' : 'low';
  let adjustment = 0;
  if (count >= 6 && rate <= 0.25) adjustment = -200;
  else if (count >= 3 && rate < 0.5) adjustment = -100;
  else if (count >= 10 && rate >= 0.9 && shortReviews.size === 0) adjustment = 200;
  else if (count >= 5 && rate >= 0.8 && shortReviews.size === 0) adjustment = 100;
  else if (count >= 3 && shortReviews.size >= 2) adjustment = -100;

  const target = normalizedTarget(center + adjustment);
  const evidence = `${accepted} of ${count} recent distinct Codeforces problems near your target were accepted.`;
  const reviewNote = shortReviews.size ? ` ${shortReviews.size} recent ${shortReviews.size === 1 ? 'review has' : 'reviews have'} a short interval.` : '';
  const localNote = selfReported.size ? ` ${selfReported.size} self-reported ${selfReported.size === 1 ? 'problem is' : 'problems are'} also recorded without dates.` : '';
  const guidance = count < 3 ? ' Not enough recent judged problems to adjust the target.'
    : target > center ? ' Recent results support a small increase.'
    : target < center ? ' A lower target may help reinforce this topic.'
    : ' Keep the current target while gathering more evidence.';
  return { target, confidence, sampleSize: count, reason: evidence + reviewNote + localNote + guidance };
}
