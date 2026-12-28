import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { matchesTopic, type LearningProblem } from '@/features/practice/model/learning';
import { masteryBand, masteryTarget, type MasteryLevel } from '@/features/practice/model/mastery';
import { createReview, dueReviews, reviewKey, reviewProblem, type ReviewCard } from '@/features/practice/model/reviewScheduler';
import { localDay, type DailyPlan, type TrainingState, type TrainingTask } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

const DAY = 86_400_000;

export function suggestionReason(pick: LearningProblem, topicTitle: string, target: number): string {
  const subject = topicTitle.toLocaleLowerCase();
  if (pick.prior === 'saved') return `You saved this ${subject} problem to your queue.`;
  if (pick.prior === 'attempted') return `You have attempted this ${subject} problem. Revisit your approach.`;
  if (Math.abs(pick.problem.rating - target) > 300) return `An available ${subject} problem in this level, rated ${pick.problem.rating.toLocaleString()}. Your target is ${target.toLocaleString()}.`;
  if (pick.step === 'Warm-up') return `A gentler ${subject} problem to warm up near your ${target.toLocaleString()} target.`;
  if (pick.step === 'Stretch') return `A ${subject} problem above your ${target.toLocaleString()} target to stretch your skills.`;
  return `A ${subject} problem near your ${target.toLocaleString()} target.`;
}

export function buildDailyPlan(options: {
  topicId: string; level: MasteryLevel; target: number; suggestionTarget?: number; minutes: TrainingState['minutes']; now: number;
  suggestions: readonly LearningProblem[]; cards: readonly ReviewCard[];
}): DailyPlan {
  const { topicId, level, target, suggestionTarget = target, minutes, now, suggestions, cards } = options;
  const selectedTopic = PRACTICE_TOPICS.find(topic => topic.id === topicId);
  const title = selectedTopic?.title ?? topicId;
  const center = selectedTopic ? masteryTarget(selectedTopic, level, suggestionTarget) : suggestionTarget;
  const tasks: TrainingTask[] = [{ id: `study:${topicId}:${level}`, kind: 'study', topicId, level,
    minutes: minutes === 30 ? 10 : minutes === 60 ? 15 : 20, reason: `Study the ${title} lesson and check your reasoning.` }];
  const used = new Set<string>();
  const reviewBudget = minutes === 30 ? 10 : minutes === 60 ? 15 : 20;
  const reviews = dueReviews(cards, now).slice(0, minutes === 90 ? 2 : 1);
  for (const card of reviews) {
    const key = reviewKey(card.problem);
    if (!key || used.has(key)) continue;
    used.add(key);
    const topic = PRACTICE_TOPICS.find(item => item.id === card.topicId);
    tasks.push({ id: `review:${key}`, kind: 'review', topicId: card.topicId,
      level: topic && card.problem.rating !== undefined ? masteryBand(topic, card.problem.rating) : level,
      minutes: Math.floor(reviewBudget / reviews.length), problem: card.problem,
      reason: 'This review is due. Recall the approach before checking your previous work.' });
  }
  let remaining = minutes - tasks.reduce((sum, task) => sum + task.minutes, 0);
  const practice = [...suggestions].sort((a, b) => {
    const order = { Continue: 0, 'Core practice': 1, 'Warm-up': 2, Stretch: 3 };
    return order[a.step] - order[b.step];
  });
  const hasStretch = minutes !== 30 && practice.some(pick => pick.step === 'Stretch' && !used.has(reviewKey(pick.problem)));
  for (const pick of practice) {
    const key = reviewKey(pick.problem);
    if (!key || used.has(key) || remaining < 5) continue;
    const stretch = pick.step === 'Stretch';
    if (stretch && (minutes === 30 || tasks.some(task => task.kind === 'stretch'))) continue;
    const reserved = !stretch && hasStretch ? 10 : 0;
    if (remaining - reserved < 5) continue;
    const duration = Math.min(remaining - reserved, stretch ? 10 : minutes === 30 ? 10 : minutes === 60 ? 20 : 25);
    used.add(key);
    tasks.push({ id: `${stretch ? 'stretch' : 'practice'}:${key}`, kind: stretch ? 'stretch' : 'practice',
      topicId, level, minutes: duration, problem: reviewProblem(pick.problem), reason: suggestionReason(pick, title, center) });
    remaining -= duration;
  }
  return { date: localDay(now), createdAt: now, topicId, level, target, effectiveTarget: center, minutes, tasks, done: [] };
}

/** Seed at most the 20 most recent matching accepted problems from the last 30 days. */
export function syncAcceptedReviews(state: TrainingState, submissions: readonly CFSubmission[], preferredTopic: string, now: number): TrainingState {
  const topics = [...PRACTICE_TOPICS].sort((a, b) => Number(b.id === preferredTopic) - Number(a.id === preferredTopic));
  const recent = new Map<string, { submission: CFSubmission; time: number }>();
  for (const submission of submissions) {
    const contestId = submission.contestId ?? submission.problem.contestId;
    const key = reviewKey({ contestId: contestId ?? 0, index: submission.problem.index });
    const time = submission.creationTimeSeconds * 1000;
    if (!key || submission.verdict !== 'OK' || submission.problem.type !== 'PROGRAMMING'
      || !Number.isSafeInteger(time) || time > now || time < now - 30 * DAY) continue;
    if (!recent.has(key) || recent.get(key)!.time < time) recent.set(key, { submission, time });
  }
  const cards = new Map(state.cards.map(card => [reviewKey(card.problem), card]));
  const dismissed = new Set(state.dismissed);
  let changed = false;
  let count = 0;
  for (const [key, { submission, time }] of [...recent].sort((a, b) => b[1].time - a[1].time || a[0].localeCompare(b[0]))) {
    const problem = submission.problem;
    const contestId = submission.contestId ?? problem.contestId!;
    const topic = topics.find(item => (problem.rating === undefined || problem.rating >= item.minimumRating)
      && matchesTopic(problem, item, contestId));
    if (!topic) continue;
    if (++count > 20) break;
    if (dismissed.has(key)) continue;
    const existing = cards.get(key);
    if (existing) {
      if (existing.source !== 'accepted') { cards.set(key, { ...existing, source: 'accepted' }); changed = true; }
    } else if (problem.name.length > 0 && problem.name.length <= 200) {
      cards.set(key, createReview({ contestId, index: problem.index, name: problem.name, rating: problem.rating }, topic.id, 'accepted', time));
      changed = true;
    }
  }
  return changed ? { ...state, cards: [...cards.values()] } : state;
}
