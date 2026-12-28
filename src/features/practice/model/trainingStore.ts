import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { MASTERY_LEVELS, type MasteryLevel } from '@/features/practice/model/mastery';
import { reviewKey, type ReviewCard, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import { mergeReviewHistory, parseReviewHistory, type ReviewHistory } from '@/features/practice/model/reviewHistory';

export const MISTAKE_CATEGORIES = ['Understanding', 'Approach', 'Complexity', 'Implementation', 'Edge case', 'Other'] as const;
export type MistakeCategory = typeof MISTAKE_CATEGORIES[number];
export type TrainingMinutes = 30 | 60 | 90;
export type TaskKind = 'study' | 'review' | 'practice' | 'stretch';

export interface MistakeEntry {
  id: string;
  topicId: string;
  problem?: ReviewProblem;
  category: MistakeCategory;
  note: string;
  resolved: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TrainingTask {
  id: string;
  kind: TaskKind;
  topicId: string;
  level: MasteryLevel;
  minutes: number;
  reason: string;
  problem?: ReviewProblem;
}

export interface DailyPlan {
  date: string;
  createdAt: number;
  topicId: string;
  level: MasteryLevel;
  target: number;
  /** Effective rating used to select this plan's problems. Older plans omit it. */
  effectiveTarget?: number;
  minutes: TrainingMinutes;
  tasks: TrainingTask[];
  done: string[];
}

export interface TrainingState {
  version: 1;
  minutes: TrainingMinutes;
  cards: ReviewCard[];
  dismissed: string[];
  journal: MistakeEntry[];
  plan: DailyPlan | null;
  reviewHistory?: ReviewHistory;
}

export function emptyTrainingState(): TrainingState {
  return { version: 1, minutes: 60, cards: [], dismissed: [], journal: [], plan: null };
}

export function trainingStorageKey(accountId: string | null, handle: string): string {
  return 'cf-tracker-training-v1:' + encodeURIComponent(accountId ?? 'guest') + ':' + encodeURIComponent(handle.toLowerCase());
}

export function localDay(now: number): string {
  const date = new Date(now);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

const topics = new Set(PRACTICE_TOPICS.map(topic => topic.id));
const levels = new Set<string>(MASTERY_LEVELS.map(level => level.id));
const kinds = new Set<string>(['study', 'review', 'practice', 'stretch']);
const sources = new Set<string>(['accepted', 'self-reported', 'manual']);
const time = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const topic = (value: unknown): value is string => typeof value === 'string' && topics.has(value);
const level = (value: unknown): value is MasteryLevel => typeof value === 'string' && levels.has(value);
const shortText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const minutes = (value: unknown): value is TrainingMinutes => value === 30 || value === 60 || value === 90;

function parseProblem(value: unknown): ReviewProblem | null {
  if (!object(value) || typeof value.contestId !== 'number' || typeof value.index !== 'string'
    || !reviewKey({ contestId: value.contestId, index: value.index }) || !shortText(value.name, 200)) return null;
  const rating = typeof value.rating === 'number' && Number.isFinite(value.rating) && value.rating >= 0 && value.rating <= 10000
    ? value.rating : undefined;
  return { contestId: value.contestId, index: value.index, name: value.name, ...(rating === undefined ? {} : { rating }) };
}

/** Leave unreadable data untouched so a later write cannot discard it. */
export function parseTrainingState(value: unknown): TrainingState | null {
  if (!object(value) || value.version !== 1 || !minutes(value.minutes) || !Array.isArray(value.cards)
    || !Array.isArray(value.journal) || !Array.isArray(value.dismissed) || !(value.plan === null || object(value.plan))) return null;
  const reviewHistory = 'reviewHistory' in value ? parseReviewHistory(value.reviewHistory) : undefined;
  if (reviewHistory === null) return null;
  const cards = new Map<string, ReviewCard>();
  for (const item of Array.isArray(value.cards) ? value.cards : []) {
    if (!object(item)) return null;
    const problem = parseProblem(item.problem);
    if (!problem || !topic(item.topicId) || typeof item.source !== 'string' || !sources.has(item.source)
      || !Number.isInteger(item.stage) || Number(item.stage) < 0 || Number(item.stage) > 6
      || !time(item.dueAt) || !(item.lastReviewedAt === null || time(item.lastReviewedAt))
      || !(!('pausedAt' in item) || item.pausedAt === null || time(item.pausedAt))
      || !Number.isSafeInteger(item.revision) || Number(item.revision) < 0) return null;
    const card = { problem, topicId: item.topicId, source: item.source, stage: Number(item.stage), dueAt: item.dueAt,
      lastReviewedAt: item.lastReviewedAt, revision: Number(item.revision),
      ...('pausedAt' in item ? { pausedAt: item.pausedAt } : {}) } as ReviewCard;
    const key = reviewKey(problem);
    if (!cards.has(key) || cards.get(key)!.revision < card.revision) cards.set(key, card);
  }
  const journal = new Map<string, MistakeEntry>();
  for (const item of Array.isArray(value.journal) ? value.journal : []) {
    if (!object(item) || !shortText(item.id, 100) || !topic(item.topicId)
      || !MISTAKE_CATEGORIES.some(category => category === item.category) || !shortText(item.note, 2000)
      || typeof item.resolved !== 'boolean' || !time(item.createdAt) || !time(item.updatedAt)) return null;
    const problem = item.problem === undefined ? undefined : parseProblem(item.problem);
    if (problem === null) return null;
    const entry = { id: item.id, topicId: item.topicId, problem, category: item.category, note: item.note,
      resolved: item.resolved, createdAt: item.createdAt, updatedAt: item.updatedAt } as MistakeEntry;
    if (!journal.has(entry.id) || journal.get(entry.id)!.updatedAt < entry.updatedAt) journal.set(entry.id, entry);
  }
  let plan: DailyPlan | null = null;
  const p = value.plan;
  if (object(p) && typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && time(p.createdAt)
    && topic(p.topicId) && level(p.level) && typeof p.target === 'number' && Number.isFinite(p.target)
    && (!('effectiveTarget' in p) || (typeof p.effectiveTarget === 'number' && Number.isSafeInteger(p.effectiveTarget)
      && p.effectiveTarget >= 800 && p.effectiveTarget <= 10000))
    && minutes(p.minutes) && Array.isArray(p.tasks) && Array.isArray(p.done)) {
    const tasks = new Map<string, TrainingTask>();
    for (const item of p.tasks) {
      if (!object(item) || !shortText(item.id, 100) || typeof item.kind !== 'string' || !kinds.has(item.kind)
        || !topic(item.topicId) || !level(item.level) || !Number.isSafeInteger(item.minutes)
        || Number(item.minutes) <= 0 || Number(item.minutes) > 90 || !shortText(item.reason, 400)) return null;
      const problem = item.problem === undefined ? undefined : parseProblem(item.problem);
      if (problem === null || (item.kind !== 'study' && !problem)) return null;
      tasks.set(item.id, { id: item.id, kind: item.kind as TaskKind, topicId: item.topicId, level: item.level,
        minutes: Number(item.minutes), reason: item.reason, problem });
    }
    if (tasks.size !== p.tasks.length || p.done.some(id => typeof id !== 'string' || !tasks.has(id))) return null;
    plan = { date: p.date, createdAt: p.createdAt, topicId: p.topicId, level: p.level, target: p.target,
      ...(typeof p.effectiveTarget === 'number' ? { effectiveTarget: p.effectiveTarget } : {}),
      minutes: p.minutes, tasks: [...tasks.values()], done: [...new Set(p.done.filter((id): id is string => typeof id === 'string' && tasks.has(id)))] };
  } else if (p !== null) return null;
  if (value.dismissed.some(key => typeof key !== 'string' || !/^[1-9]\d*\/[A-Z][0-9]{0,2}$/.test(key))) return null;
  const dismissed = [...new Set(value.dismissed as string[])];
  return { version: 1, minutes: minutes(value.minutes) ? value.minutes : 60, cards: [...cards.values()], dismissed,
    journal: [...journal.values()], plan, ...(reviewHistory ? { reviewHistory } : {}) };
}

export function readTrainingState(key: string): { state: TrainingState; error: string | null } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { state: emptyTrainingState(), error: null };
    const parsed = parseTrainingState(JSON.parse(raw) as unknown);
    return parsed ? { state: parsed, error: null } : { state: emptyTrainingState(), error: 'Saved training data could not be read. It has been left untouched.' };
  } catch {
    return { state: emptyTrainingState(), error: 'Browser training storage is unavailable or unreadable. Saved data has been left untouched.' };
  }
}

/** Guest import is explicit and never replaces the profile's plan or preferences. */
export function mergeTrainingProgress(profile: TrainingState, guest: TrainingState): TrainingState {
  const cards = new Map(guest.cards.map(card => [reviewKey(card.problem), card]));
  for (const card of profile.cards) cards.set(reviewKey(card.problem), card);
  const profileCards = new Set(profile.cards.map(card => reviewKey(card.problem)));
  const dismissed = new Set([...guest.dismissed.filter(key => !profileCards.has(key)), ...profile.dismissed]);
  for (const key of dismissed) cards.delete(key);
  const journal = new Map(guest.journal.map(entry => [entry.id, entry]));
  for (const entry of profile.journal) journal.set(entry.id, entry);
  const reviewHistory = mergeReviewHistory(profile.reviewHistory, guest.reviewHistory);
  return { ...profile, cards: [...cards.values()], dismissed: [...dismissed], journal: [...journal.values()],
    ...(reviewHistory ? { reviewHistory } : {}) };
}
