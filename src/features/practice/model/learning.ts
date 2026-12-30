import { PRACTICE_TOPIC_CEILINGS, PRACTICE_TOPICS, type PracticeTopic } from '@/features/practice/model/curriculum';
import { curatedTopicIds, excludedTopicTags, isCuratedTopicProblem } from '@/features/practice/model/topicProblems';
import { emptyMasteryBands, MASTERY_LEVELS, masteryBand, studyKey, summarizeMastery, type TopicMastery } from '@/features/practice/model/mastery';
import { unmetPrerequisites } from '@/features/practice/model/prerequisites';
import type { CFProblem, CFSubmission } from '@/shared/types';

export const TOPIC_SOLVES_REQUIRED = 3;

export interface TopicProgress {
  topic: PracticeTopic;
  solved: number;
  practiced: number;
  attempted: number;
  complete: boolean;
}

export interface LearningProblem {
  problem: CFProblem & { contestId: number; rating: number };
  step: 'Warm-up' | 'Core practice' | 'Stretch' | 'Continue';
  prior: 'new' | 'attempted' | 'saved';
}

export interface LearningPreferences {
  selectedTopic: string | null;
  read: string[];
  skipped: string[];
  practiced: PracticeRecord[];
  studied?: string[];
}

export interface PracticeRecord {
  topicId: string;
  contestId: number;
  index: string;
  name: string;
  rating: number;
  /** Local time when the learner marked practice, in milliseconds. Older records are undated. */
  recordedAt?: number;
}

function validPracticeDate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 8_640_000_000_000_000;
}

export const EMPTY_LEARNING_PREFERENCES: LearningPreferences = { selectedTopic: null, read: [], skipped: [], practiced: [] };

export function learningStorageKey(accountId: string | null, handle: string): string {
  return 'cf-tracker-learning-v1:' + encodeURIComponent(accountId ?? 'guest') + ':' + encodeURIComponent(handle.toLowerCase());
}

function parseLearningPreferences(value: unknown): LearningPreferences | null {
  if (typeof value !== 'object' || value === null) return null;
  const data = value as Record<string, unknown>;
  const known = new Set(PRACTICE_TOPICS.map(topic => topic.id));
  const ids = (items: unknown): string[] => Array.isArray(items)
    ? [...new Set(items.filter((id): id is string => typeof id === 'string' && known.has(id)))] : [];
  const practiced = Array.isArray(data.practiced) ? data.practiced.flatMap((item: unknown): PracticeRecord[] => {
    if (typeof item !== 'object' || item === null) return [];
    const record = item as Record<string, unknown>;
    if (typeof record.topicId !== 'string' || !known.has(record.topicId)
      || typeof record.contestId !== 'number' || !Number.isSafeInteger(record.contestId) || record.contestId <= 0
      || typeof record.index !== 'string' || !/^[A-Z][0-9]{0,2}$/.test(record.index)
      || typeof record.name !== 'string' || typeof record.rating !== 'number' || !Number.isFinite(record.rating)) return [];
    if (record.recordedAt !== undefined && !validPracticeDate(record.recordedAt)) return [];
    return [{ topicId: record.topicId, contestId: record.contestId, index: record.index, name: record.name, rating: record.rating,
      ...(record.recordedAt !== undefined ? { recordedAt: record.recordedAt } : {}) }];
  }) : [];
  return {
    selectedTopic: typeof data.selectedTopic === 'string' && known.has(data.selectedTopic) ? data.selectedTopic : null,
    read: ids(data.read),
    skipped: ids(data.skipped),
    practiced,
    studied: Array.isArray(data.studied) ? [...new Set(data.studied.filter((key): key is string =>
      typeof key === 'string' && [...known].some(id => MASTERY_LEVELS.some(level => key === studyKey(id, level.id))))) ] : [],
  };
}

export function readLearningPreferences(key: string): LearningPreferences {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? parseLearningPreferences(JSON.parse(raw) as unknown) ?? EMPTY_LEARNING_PREFERENCES : EMPTY_LEARNING_PREFERENCES;
  } catch { return EMPTY_LEARNING_PREFERENCES; }
}

/** Fail closed before modifying a saved record that cannot be safely decoded. */
export function readLearningPreferencesForUpdate(key: string): LearningPreferences | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { ...EMPTY_LEARNING_PREFERENCES };
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const record = data as Record<string, unknown>;
    if (Object.keys(record).some(key => !['selectedTopic', 'read', 'skipped', 'practiced', 'studied'].includes(key))) return null;
    const parsed = parseLearningPreferences(data);
    if (!parsed || record.selectedTopic !== parsed.selectedTopic
      || !Array.isArray(record.read) || record.read.length !== parsed.read.length
      || !Array.isArray(record.skipped) || record.skipped.length !== parsed.skipped.length
      || !Array.isArray(record.practiced) || record.practiced.length !== parsed.practiced.length
      || (record.studied !== undefined && (!Array.isArray(record.studied) || record.studied.length !== parsed.studied?.length))
      || record.practiced.some(item => Object.keys(item as object).some(key =>
        !['topicId', 'contestId', 'index', 'name', 'rating', 'recordedAt'].includes(key)))) return null;
    return parsed;
  } catch { return null; }
}

export function writeLearningPreferences(key: string, value: LearningPreferences): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

/** Copy guest records into a profile without discarding either set of records. */
export function mergeLearningPreferences(profile: LearningPreferences, guest: LearningPreferences): LearningPreferences {
  const records = new Map<string, PracticeRecord>();
  for (const record of [...guest.practiced, ...profile.practiced]) {
    const key = record.topicId + ':' + identity(record.contestId, record.index);
    const previous = records.get(key);
    const dates = [previous?.recordedAt, record.recordedAt].filter(validPracticeDate);
    records.set(key, { ...record, ...(dates.length ? { recordedAt: Math.max(...dates) } : {}) });
  }
  return {
    selectedTopic: profile.selectedTopic ?? guest.selectedTopic,
    read: [...new Set([...profile.read, ...guest.read])],
    skipped: [...new Set([...profile.skipped, ...guest.skipped])],
    practiced: [...records.values()],
    studied: [...new Set([...(profile.studied ?? []), ...(guest.studied ?? [])])],
  };
}

function identity(contestId: number | null | undefined, index: string): string {
  return contestId == null || !Number.isSafeInteger(contestId) || contestId <= 0 || !/^[A-Z][0-9]{0,2}$/.test(index)
    ? '' : String(contestId) + '/' + index;
}

export function matchesTopic(problem: CFProblem, topic: PracticeTopic, contestId = problem.contestId): boolean {
  if (isCuratedTopicProblem(topic.id, contestId, problem.index)) return true;
  const tags = new Set(problem.tags ?? []);
  if (!topic.tags.some(tag => tags.has(tag))) return false;
  // Broad tags also occur on more advanced problems. Keep introductory graph
  // and container lessons focused on their own techniques.
  if (excludedTopicTags(topic.id).some(tag => tags.has(tag))) return false;
  return true;
}

const topicsByTag = new Map<string, PracticeTopic[]>();
for (const topic of PRACTICE_TOPICS) {
  for (const tag of topic.tags) topicsByTag.set(tag, [...(topicsByTag.get(tag) ?? []), topic]);
}
const curatedTopics = PRACTICE_TOPICS.filter(topic => curatedTopicIds(topic.id).length > 0);

/** Preserve submission order and the same matching rules while sharing work across topics. */
export function indexTopicSubmissions(submissions: readonly CFSubmission[]): ReadonlyMap<string, readonly CFSubmission[]> {
  const indexed = new Map<string, CFSubmission[]>();
  for (const submission of submissions) {
    const problem = submission.problem;
    if (problem.type !== 'PROGRAMMING') continue;
    const contestId = submission.contestId ?? problem.contestId;
    const candidates = new Set<PracticeTopic>();
    for (const tag of problem.tags ?? []) {
      for (const topic of topicsByTag.get(tag) ?? []) candidates.add(topic);
    }
    for (const topic of curatedTopics) {
      if (isCuratedTopicProblem(topic.id, contestId, problem.index)) candidates.add(topic);
    }
    for (const topic of candidates) {
      if (!matchesTopic(problem, topic, contestId)) continue;
      const bucket = indexed.get(topic.id);
      if (bucket) bucket.push(submission);
      else indexed.set(topic.id, [submission]);
    }
  }
  return indexed;
}

function acceptedTopicIdentity(topic: PracticeTopic, submission: CFSubmission): string | null {
  const problem = submission.problem;
  const contestId = submission.contestId ?? problem.contestId;
  const key = identity(contestId, problem.index);
  if (submission.verdict !== 'OK' || !key || problem.type !== 'PROGRAMMING'
    || problem.rating === undefined || !Number.isFinite(problem.rating) || problem.rating < topic.minimumRating
    || !matchesTopic(problem, topic, contestId)) return null;
  return key;
}

/** Most recent dated judged evidence in the loaded history. */
export function latestTopicAcceptance(topic: PracticeTopic, submissions: readonly CFSubmission[]): number | null {
  let latest: number | null = null;
  for (const submission of submissions) {
    const seconds = submission.creationTimeSeconds;
    if (acceptedTopicIdentity(topic, submission) && Number.isFinite(seconds) && seconds > 0
      && seconds <= 8_640_000_000_000 && (latest === null || seconds > latest)) latest = seconds;
  }
  return latest;
}

/** Report dates as recorded, without assigning dates to older self-reports. */
export function topicSelfReportDates(topic: PracticeTopic, records: readonly PracticeRecord[]): { latest: number | null; undated: boolean } {
  let latest: number | null = null;
  let undated = false;
  for (const record of records) {
    if (record.topicId !== topic.id || !identity(record.contestId, record.index)
      || !Number.isFinite(record.rating) || record.rating < topic.minimumRating) continue;
    if (!validPracticeDate(record.recordedAt)) undated = true;
    else if (latest === null || record.recordedAt > latest) latest = record.recordedAt;
  }
  return { latest, undated };
}

/** Mastery is independent of the target slider and counts each problem once. */
export function getTopicMastery(
  topic: PracticeTopic, submissions: readonly CFSubmission[], records: readonly PracticeRecord[] = [],
): TopicMastery {
  const completed = new Map<string, { rating: number; accepted: boolean }>();
  for (const record of records) {
    const key = identity(record.contestId, record.index);
    if (record.topicId === topic.id && key && Number.isFinite(record.rating) && record.rating >= topic.minimumRating) {
      completed.set(key, { rating: record.rating, accepted: false });
    }
  }
  for (const submission of submissions) {
    const key = acceptedTopicIdentity(topic, submission);
    if (key) completed.set(key, { rating: submission.problem.rating!, accepted: true });
  }
  const bands = emptyMasteryBands();
  let accepted = 0;
  for (const item of completed.values()) {
    bands[masteryBand(topic, item.rating)]++;
    if (item.accepted) accepted++;
  }
  return summarizeMastery(bands, accepted, completed.size - accepted);
}

export function topicTarget(topic: PracticeTopic, target: number, customTarget = false): number {
  const requested = Number.isFinite(target) ? target : 800;
  const ceiling = customTarget ? requested : PRACTICE_TOPIC_CEILINGS[topic.id] ?? requested;
  return Math.max(topic.minimumRating, Math.min(requested, ceiling));
}

export function getTopicProgress(submissions: readonly CFSubmission[], target: number, records: readonly PracticeRecord[] = [], customTarget = false,
  indexed = indexTopicSubmissions(submissions)): TopicProgress[] {
  return PRACTICE_TOPICS.map(topic => {
    const floor = Math.max(topic.minimumRating, topicTarget(topic, target, customTarget) - 200);
    const attempted = new Set<string>();
    const solved = new Set<string>();
    for (const submission of indexed.get(topic.id) ?? []) {
      const problem = submission.problem;
      const key = identity(submission.contestId ?? problem.contestId, problem.index);
      if (!key || problem.type !== 'PROGRAMMING' || !matchesTopic(problem, topic, submission.contestId ?? problem.contestId) || problem.rating === undefined
        || !Number.isFinite(problem.rating) || problem.rating < floor) continue;
      attempted.add(key);
      if (submission.verdict === 'OK') solved.add(key);
    }
    const practiced = new Set(solved);
    for (const record of records) {
      const key = identity(record.contestId, record.index);
      if (record.topicId === topic.id && key && Number.isFinite(record.rating) && record.rating >= floor) practiced.add(key);
    }
    return { topic, solved: solved.size, practiced: practiced.size, attempted: attempted.size, complete: practiced.size >= TOPIC_SOLVES_REQUIRED };
  });
}

export function chooseNextTopic(progress: readonly TopicProgress[], skipped: readonly string[],
  masteries?: ReadonlyMap<string, TopicMastery>): TopicProgress | null {
  const done = new Set([...progress.filter(item => item.complete).map(item => item.topic.id), ...skipped]);
  const eligible = progress.filter(item => !done.has(item.topic.id) && (masteries
    ? unmetPrerequisites(item.topic, masteries, skipped).length === 0
    : item.topic.prerequisites.every(id => done.has(id))));
  // When several prerequisites are met, address repeated difficulty first.
  const struggling = eligible
    .filter(item => item.attempted >= 3 && item.solved / item.attempted < 0.7)
    .sort((a, b) => a.solved / a.attempted - b.solved / b.attempted || b.attempted - a.attempted);
  return struggling[0] ?? eligible[0] ?? null;
}

/** Report availability using the same completion and level rules as recommendations. */
export function getAvailableTopicIds(
  problems: readonly CFProblem[], submissions: readonly CFSubmission[], records: readonly PracticeRecord[],
  masteries: ReadonlyMap<string, TopicMastery>,
): Set<string> {
  const completed = new Set<string>();
  for (const submission of submissions) {
    if (submission.verdict === 'OK') completed.add(identity(submission.contestId ?? submission.problem.contestId, submission.problem.index));
  }
  for (const record of records) {
    if (Number.isFinite(record.rating)) completed.add(identity(record.contestId, record.index));
  }
  const fresh = problems.filter(problem => {
    const key = identity(problem.contestId, problem.index);
    return key && !completed.has(key) && problem.type === 'PROGRAMMING'
      && problem.rating !== undefined && Number.isFinite(problem.rating);
  });
  return new Set(PRACTICE_TOPICS.filter(topic => {
    const level = masteries.get(topic.id)?.nextLevel;
    return level && fresh.some(problem => problem.rating! >= topic.minimumRating
      && masteryBand(topic, problem.rating!) === level && matchesTopic(problem, topic));
  }).map(topic => topic.id));
}

export function getLearningProblems(
  topic: PracticeTopic,
  target: number,
  problems: readonly CFProblem[],
  submissions: readonly CFSubmission[],
  queued: readonly Pick<CFProblem, 'contestId' | 'index'>[],
  records: readonly PracticeRecord[] = [],
  customTarget = false,
  fullBand = false,
): LearningProblem[] {
  const completed = new Set<string>();
  const attempted = new Set<string>();
  for (const submission of submissions) {
    const key = identity(submission.contestId ?? submission.problem.contestId, submission.problem.index);
    if (!key) continue;
    attempted.add(key);
    if (submission.verdict === 'OK') completed.add(key);
  }
  const saved = new Set(queued.map(problem => identity(problem.contestId, problem.index)));
  // A problem practiced in any topic is already familiar. Keep mastery credit
  // topic-specific, but avoid recommending it again as fresh practice.
  for (const record of records) {
    if (Number.isFinite(record.rating)) completed.add(identity(record.contestId, record.index));
  }
  const candidates = new Map<string, LearningProblem['problem']>();
  const center = topicTarget(topic, target, customTarget);
  const floor = fullBand ? topic.minimumRating : Math.max(topic.minimumRating, center - 200);
  for (const problem of problems) {
    if (problem.type !== 'PROGRAMMING' || problem.contestId === undefined || problem.rating === undefined || !Number.isFinite(problem.rating)
      || problem.rating < floor || (!fullBand && problem.rating > center + 300)
      || !matchesTopic(problem, topic)) continue;
    const key = identity(problem.contestId, problem.index);
    if (key && !completed.has(key)) candidates.set(key, { ...problem, contestId: problem.contestId, rating: problem.rating });
  }
  const result: LearningProblem[] = [];
  const used = new Set<string>();
  const steps: Array<{ step: LearningProblem['step']; rating: number; resume: boolean }> = [
    { step: 'Continue', rating: center, resume: true },
    { step: 'Warm-up', rating: Math.max(topic.minimumRating, center - 200), resume: false },
    { step: 'Core practice', rating: center, resume: false },
    { step: 'Stretch', rating: center + 200, resume: false },
  ];
  for (const { step, rating, resume } of steps) {
    const compare = ([keyA, a]: [string, LearningProblem['problem']], [keyB, b]: [string, LearningProblem['problem']]) => {
      const priorityA = resume ? Number(!saved.has(keyA)) : Number(attempted.has(keyA) || saved.has(keyA));
      const priorityB = resume ? Number(!saved.has(keyB)) : Number(attempted.has(keyB) || saved.has(keyB));
      return priorityA - priorityB
        || Math.abs(a.rating - rating) - Math.abs(b.rating - rating)
        || (a.tags?.length ?? 0) - (b.tags?.length ?? 0)
        || a.contestId - b.contestId || a.index.localeCompare(b.index, undefined, { numeric: true });
    };
    // Each step needs only its best candidate. A single scan avoids sorting the
    // full topic bank and preserves insertion order when two candidates tie.
    let pick: [string, LearningProblem['problem']] | undefined;
    for (const entry of candidates) {
      const [key, problem] = entry;
      if (used.has(key) || (resume && !saved.has(key) && !attempted.has(key))
        || (step === 'Warm-up' && problem.rating > center)
        || (step === 'Core practice' && Math.abs(problem.rating - center) > 200)
        || (step === 'Stretch' && problem.rating <= center)) continue;
      if (!pick || compare(entry, pick) < 0) pick = entry;
    }
    if (!pick) continue;
    const [key, problem] = pick;
    used.add(key);
    result.push({ problem, step, prior: saved.has(key) ? 'saved' : attempted.has(key) ? 'attempted' : 'new' });
  }
  return result;
}

export type TopicProblemStatus = 'solved' | 'practiced' | 'practiced-elsewhere' | 'saved' | 'attempted' | 'unmarked';

export interface TopicBankProblem {
  problem: LearningProblem['problem'];
  status: TopicProblemStatus;
}

/** Return the full rated topic set, ordered around the learner's target. */
export function getTopicProblemBank(
  topic: PracticeTopic,
  target: number,
  problems: readonly CFProblem[],
  submissions: readonly CFSubmission[],
  queued: readonly Pick<CFProblem, 'contestId' | 'index'>[],
  records: readonly PracticeRecord[] = [],
): TopicBankProblem[] {
  const statuses = new Map<string, TopicProblemStatus>();
  for (const submission of submissions) {
    const key = identity(submission.contestId ?? submission.problem.contestId, submission.problem.index);
    if (key && (submission.verdict === 'OK' || !statuses.has(key))) {
      statuses.set(key, submission.verdict === 'OK' ? 'solved' : 'attempted');
    }
  }
  for (const item of queued) {
    const key = identity(item.contestId, item.index);
    if (key && statuses.get(key) !== 'solved') statuses.set(key, 'saved');
  }
  for (const record of records) {
    const key = identity(record.contestId, record.index);
    if (!key || !Number.isFinite(record.rating)) continue;
    const status = statuses.get(key);
    if (status === 'solved' || status === 'practiced') continue;
    if (record.topicId === topic.id) statuses.set(key, 'practiced');
    else if (status === undefined || status === 'attempted') statuses.set(key, 'practiced-elsewhere');
  }
  const unique = new Map<string, TopicBankProblem>();
  for (const problem of problems) {
    if (problem.type !== 'PROGRAMMING' || problem.contestId === undefined || problem.rating === undefined
      || !Number.isFinite(problem.rating) || problem.rating < topic.minimumRating || !matchesTopic(problem, topic)) continue;
    const key = identity(problem.contestId, problem.index);
    if (key) unique.set(key, {
      problem: { ...problem, contestId: problem.contestId, rating: problem.rating },
      status: statuses.get(key) ?? 'unmarked',
    });
  }
  const center = topicTarget(topic, target, true);
  const completed = (status: TopicProblemStatus) => Number(status === 'solved' || status === 'practiced');
  return [...unique.values()].sort((a, b) =>
    completed(a.status) - completed(b.status)
    || Math.abs(a.problem.rating - center) - Math.abs(b.problem.rating - center)
    || a.problem.rating - b.problem.rating
    || b.problem.contestId - a.problem.contestId
    || a.problem.index.localeCompare(b.problem.index, undefined, { numeric: true })
  );
}
