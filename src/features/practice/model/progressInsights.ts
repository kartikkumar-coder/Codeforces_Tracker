import { PRACTICE_TOPICS, type PracticeTopic } from '@/features/practice/model/curriculum';
import { matchesTopic, type PracticeRecord } from '@/features/practice/model/learning';
import { masteryBand, type MasteryLevel } from '@/features/practice/model/mastery';
import { reviewCycleKey, type ReviewHistory } from '@/features/practice/model/reviewHistory';
import { reviewKey, type ReviewCard } from '@/features/practice/model/reviewScheduler';
import type { CFProblem, CFSubmission } from '@/shared/types';

export const INSIGHT_DAYS = [7, 30, 90] as const;
export type InsightDays = typeof INSIGHT_DAYS[number];
export type HistoryQuality = 'loading' | 'unavailable' | 'stale' | 'partial' | 'complete';
const DAY = 86_400_000;
const FINAL = new Set(['OK', 'PARTIAL', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR',
  'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'IDLENESS_LIMIT_EXCEEDED', 'CHALLENGED']);

export interface InsightTopic {
  topic: PracticeTopic; judged: number; accepted: number; rate: number | null; selfReported: number;
}
export interface ProgressInsights {
  from: number; to: number; judged: number; accepted: number; rate: number | null; submissions: number;
  topics: InsightTopic[]; coveredTopics: number; selfReported: number;
  reviews: { since: number | null; completedInRange: number; dueCycles: number; completedCycles: number; rate: number | null; dueNow: number };
}
interface Outcome { key: string; problem: CFProblem; accepted: boolean; time: number; id: number; topicIds: string[] }
interface Inputs {
  days: InsightDays; now: number; submissions: readonly CFSubmission[]; records: readonly PracticeRecord[];
  cards: readonly ReviewCard[]; reviewHistory?: ReviewHistory;
}
const rate = (n: number, d: number) => d ? n / d : null;

/** Distinct judged problems are the denominator. An acceptance wins over other verdicts in the window. */
export function getProgressInsights({ days, now, submissions, records, cards, reviewHistory }: Inputs) {
  const from = now - days * DAY;
  const byId = new Map<number, CFSubmission>();
  for (const s of submissions) {
    const time = s.creationTimeSeconds * 1000;
    if (!Number.isSafeInteger(s.id) || s.id <= 0 || !Number.isSafeInteger(time) || time < from || time > now
      || !FINAL.has(s.verdict) || s.problem.type !== 'PROGRAMMING'
      || !reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index })) continue;
    const old = byId.get(s.id);
    if (!old || (s.verdict === 'OK' && old.verdict !== 'OK')) byId.set(s.id, s);
  }
  const outcomes = new Map<string, Outcome>();
  for (const s of byId.values()) {
    const contestId = s.contestId ?? s.problem.contestId!;
    const key = reviewKey({ contestId, index: s.problem.index });
    const time = s.creationTimeSeconds * 1000;
    const accepted = s.verdict === 'OK';
    const old = outcomes.get(key);
    if (old && (old.accepted && !accepted || old.accepted === accepted && (old.time > time || old.time === time && old.id >= s.id))) continue;
    outcomes.set(key, { key, problem: s.problem, accepted, time, id: s.id,
      topicIds: PRACTICE_TOPICS.filter(t => matchesTopic(s.problem, t, contestId)).map(t => t.id) });
  }
  const self = new Map<string, Set<string>>();
  for (const record of records) {
    const key = reviewKey(record);
    if (!key || !PRACTICE_TOPICS.some(t => t.id === record.topicId)) continue;
    const keys = self.get(record.topicId) ?? new Set<string>(); keys.add(key); self.set(record.topicId, keys);
  }
  const all = [...outcomes.values()];
  const topics: InsightTopic[] = PRACTICE_TOPICS.map(topic => {
    const matches = all.filter(o => o.topicIds.includes(topic.id));
    const accepted = matches.filter(o => o.accepted).length;
    return { topic, judged: matches.length, accepted, rate: rate(accepted, matches.length), selfReported: self.get(topic.id)?.size ?? 0 };
  });
  const accepted = all.filter(o => o.accepted).length;
  const selfKeys = new Set([...self.values()].flatMap(keys => [...keys]));
  // Count known cycles due in the window, including overdue cards first tracked
  // today. Earlier unrecorded completions cannot be reconstructed.
  const cohortStart = reviewHistory ? from : Infinity;
  const completed = new Set<string>();
  const due = new Set<string>();
  let completedInRange = 0;
  for (const event of reviewHistory?.events ?? []) {
    if (event.reviewedAt > now) continue;
    if (event.reviewedAt >= from) completedInRange++;
    if (event.dueAt >= cohortStart && event.dueAt <= now) {
      const key = reviewCycleKey(event); completed.add(key); due.add(key);
    }
  }
  const currentCards = new Map(cards.map(c => [reviewKey(c.problem), c]));
  let dueNow = 0;
  for (const [key, card] of currentCards) {
    if (!key || card.pausedAt != null || card.dueAt > now) continue;
    dueNow++;
    if (card.dueAt >= cohortStart) due.add(reviewCycleKey({ key, dueAt: card.dueAt }));
  }
  const insights: ProgressInsights = { from, to: now, judged: all.length, accepted, rate: rate(accepted, all.length),
    submissions: byId.size, topics, coveredTopics: topics.filter(t => t.judged > 0).length, selfReported: selfKeys.size,
    reviews: { since: reviewHistory?.since ?? null, completedInRange, dueCycles: due.size, completedCycles: completed.size,
      rate: rate(completed.size, due.size), dueNow } };
  return { insights, outcomes: all };
}

export type InsightSuggestion = { id: string; kind: 'focus'; topicId: string; reason: string }
  | { id: string; kind: 'target'; target: number; reason: string };

// A stable evidence fingerprint prevents repeated adjustments from the same results.
function evidenceId(outcomes: readonly Outcome[]): string {
  const data = outcomes.map(o => `${o.key}:${Number(o.accepted)}`).sort().join('|');
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Suggestions never modify preferences. Require complete, fresh evidence and a useful sample. */
export function getInsightSuggestions(result: ReturnType<typeof getProgressInsights>, quality: HistoryQuality,
  topic: PracticeTopic, baseline: number, level: MasteryLevel): InsightSuggestion[] {
  if (quality !== 'complete') return [];
  const suggestions: InsightSuggestion[] = [];
  const focus = result.insights.topics.filter(t => t.topic.id !== topic.id && t.judged >= 3 && t.rate !== null && t.rate < 0.5)
    .sort((a, b) => a.rate! - b.rate! || b.judged - a.judged)[0];
  if (focus) suggestions.push({ id: `focus:${focus.topic.id}:${evidenceId(result.outcomes.filter(o => o.topicIds.includes(focus.topic.id)))}`, kind: 'focus', topicId: focus.topic.id,
    reason: `${focus.accepted} of ${focus.judged} judged problems in ${focus.topic.title} were accepted in this window.` });
  const comparable = result.outcomes.filter(o => o.topicIds.includes(topic.id) && typeof o.problem.rating === 'number'
    && Number.isFinite(o.problem.rating) && o.problem.rating >= topic.minimumRating && Math.abs(o.problem.rating - baseline) <= 200);
  const accepted = comparable.filter(o => o.accepted).length;
  const ratio = rate(accepted, comparable.length);
  const delta = comparable.length < 5 || ratio === null ? 0 : ratio >= 0.8 ? 100 : ratio <= 0.4 ? -100 : 0;
  const target = baseline + delta;
  if (delta && Number.isSafeInteger(baseline) && target >= 800 && target <= 3500 && target >= topic.minimumRating
    && masteryBand(topic, target) === level) suggestions.push({ id: `target:${topic.id}:${evidenceId(result.outcomes.filter(o => o.topicIds.includes(topic.id)))}`,
      kind: 'target', target, reason: `${accepted} of ${comparable.length} judged problems near ${baseline} were accepted in this window.` });
  return suggestions;
}
