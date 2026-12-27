import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { matchesTopic } from '@/features/practice/model/learning';
import { reviewKey, reviewProblem, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import type { CFProblem, CFSubmission } from '@/shared/types';

export const CONTEST_MINUTES = [30, 60, 90, 120, 180] as const;
export type ContestMinutes = typeof CONTEST_MINUTES[number];
const topicIds = new Set(PRACTICE_TOPICS.map(topic => topic.id));
const MAX_TIME = 8_640_000_000_000_000;

export interface ContestProblem { problem: ReviewProblem; topicId: string | null }
export interface ContestSegment { start: number; end: number | null }
export interface ContestEvidence {
  key: string;
  attempted: boolean;
  acceptedDuring: boolean;
  acceptedAfter: boolean;
  acceptedDuringAt?: number;
  acceptedAfterAt?: number;
}
export const CONTEST_GOALS = ['none', 'easy-first', 'time-box', 'balanced'] as const;
export type ContestGoal = typeof CONTEST_GOALS[number];
export const CHECKPOINT_MINUTES = [0, 15, 30, 60] as const;
export type CheckpointMinutes = typeof CHECKPOINT_MINUTES[number];
export interface ContestWork { key: string; start: number; end: number | null }
export interface ContestStrategy {
  goal: ContestGoal;
  checkpointMinutes: CheckpointMinutes;
  acknowledged: number;
  work: ContestWork[];
}
export interface ContestSession {
  id: string;
  contestId: number;
  name: string;
  minutes: ContestMinutes;
  status: 'running' | 'paused' | 'finished';
  segments: ContestSegment[];
  endedAt: number | null;
  problems: ContestProblem[];
  evidence: ContestEvidence[];
  selfSolved: string[];
  selfUpsolved: string[];
  revision: number;
  strategy?: ContestStrategy;
}
export interface ContestStore { version: 1; sessions: ContestSession[] }

export const emptyContestStore = (): ContestStore => ({ version: 1, sessions: [] });
export const contestStorageKey = (account: string | null, handle: string) =>
  'cf-tracker-contests-v1:' + encodeURIComponent(account ?? 'guest') + ':' + encodeURIComponent(handle.toLowerCase());

const time = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_TIME;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const text = (s: unknown, max: number): s is string => typeof s === 'string' && s.length > 0 && s.length <= max;

/** Reject malformed saved data so it is never replaced with an empty store. */
export function parseContestStore(value: unknown): ContestStore | null {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.sessions) || value.sessions.length > 30) return null;
  const ids = new Set<string>();
  let active = 0;
  for (const s of value.sessions as unknown[]) {
    if (!object(s) || !text(s.id, 100) || ids.has(s.id) || !positive(s.contestId) || !text(s.name, 200)
      || !CONTEST_MINUTES.some(m => m === s.minutes) || !['running', 'paused', 'finished'].includes(String(s.status))
      || !Number.isSafeInteger(s.revision) || Number(s.revision) < 0 || !Array.isArray(s.segments)
      || !s.segments.length || s.segments.length > 200 || !Array.isArray(s.problems) || !s.problems.length
      || s.problems.length > 12 || !Array.isArray(s.evidence) || !Array.isArray(s.selfSolved) || !Array.isArray(s.selfUpsolved)) return null;
    ids.add(s.id);
    if (s.status !== 'finished') active++;
    if (active > 1 || (s.status === 'finished' ? !time(s.endedAt) : s.endedAt !== null)) return null;
    let previousEnd = 0;
    let elapsed = 0;
    for (let i = 0; i < s.segments.length; i++) {
      const segment: unknown = s.segments[i];
      if (!object(segment) || !time(segment.start) || segment.start < previousEnd) return null;
      const open = s.status === 'running' && i === s.segments.length - 1;
      if (open ? segment.end !== null : !time(segment.end) || Number(segment.end) < segment.start) return null;
      if (segment.end !== null) { elapsed += Number(segment.end) - segment.start; previousEnd = Number(segment.end); }
    }
    if (elapsed > Number(s.minutes) * 60_000 || (s.status === 'finished' && Number(s.endedAt) < previousEnd)) return null;
    const keys = new Set<string>();
    for (const item of s.problems as unknown[]) {
      if (!object(item) || !object(item.problem) || !positive(item.problem.contestId) || item.problem.contestId !== s.contestId
        || typeof item.problem.index !== 'string' || !text(item.problem.name, 200)
        || !(item.problem.rating === undefined || (typeof item.problem.rating === 'number' && Number.isFinite(item.problem.rating)
          && item.problem.rating >= 0 && item.problem.rating <= 10000))
        || !(item.topicId === null || (typeof item.topicId === 'string' && topicIds.has(item.topicId)))) return null;
      const key = reviewKey({ contestId: item.problem.contestId, index: item.problem.index });
      if (!key || keys.has(key)) return null;
      keys.add(key);
    }
    const evidenceKeys = new Set<string>();
    for (const e of s.evidence as unknown[]) {
      if (!object(e) || typeof e.key !== 'string' || !keys.has(e.key) || evidenceKeys.has(e.key)
        || typeof e.attempted !== 'boolean' || typeof e.acceptedDuring !== 'boolean' || typeof e.acceptedAfter !== 'boolean'
        || (e.acceptedDuringAt !== undefined && (!time(e.acceptedDuringAt) || !e.acceptedDuring))
        || (e.acceptedAfterAt !== undefined && (!time(e.acceptedAfterAt) || !e.acceptedAfter))) return null;
      evidenceKeys.add(e.key);
    }
    for (const list of [s.selfSolved, s.selfUpsolved]) {
      if (new Set(list).size !== list.length || list.some(key => typeof key !== 'string' || !keys.has(key))) return null;
    }
    if (s.strategy !== undefined) {
      const strategy = s.strategy;
      if (!object(strategy) || !CONTEST_GOALS.some(g => g === strategy.goal)
        || !CHECKPOINT_MINUTES.some(m => m === strategy.checkpointMinutes)
        || !Number.isSafeInteger(strategy.acknowledged) || Number(strategy.acknowledged) < 0
        || Number(strategy.acknowledged) > (strategy.checkpointMinutes === 0 ? 0 : Math.floor((Number(s.minutes) - 1) / Number(strategy.checkpointMinutes)))
        || !Array.isArray(strategy.work) || strategy.work.length > 200) return null;
      let workEnd = 0;
      for (let i = 0; i < strategy.work.length; i++) {
        const w: unknown = strategy.work[i];
        if (!object(w) || typeof w.key !== 'string' || !keys.has(w.key) || !time(w.start) || w.start < workEnd
          || !(w.end === null || time(w.end)) || (w.end === null && (s.status !== 'running' || i !== strategy.work.length - 1))
          || (w.end !== null && w.end < w.start)) return null;
        const end = w.end === null ? w.start : w.end;
        if (!(s.segments as ContestSegment[]).some(segment => w.start as number >= segment.start
          && (segment.end === null || end <= segment.end) && (w.end !== null || segment.end === null))) return null;
        workEnd = end;
      }
    }
  }
  return value as unknown as ContestStore;
}

export function contestProblems(problems: readonly CFProblem[], contestId: number): ContestProblem[] {
  const unique = new Map<string, ContestProblem>();
  for (const p of problems) {
    if (p.contestId !== contestId || p.type !== 'PROGRAMMING' || !text(p.name, 200)) continue;
    const key = reviewKey({ contestId, index: p.index });
    if (!key || unique.has(key)) continue;
    const topic = PRACTICE_TOPICS.find(t => matchesTopic(p, t));
    unique.set(key, { problem: reviewProblem({ ...p, contestId }), topicId: topic?.id ?? null });
  }
  return [...unique.values()].sort((a, b) => a.problem.index.localeCompare(b.problem.index, 'en', { numeric: true }));
}

export function createContestSession(id: string, contestId: number, name: string, minutes: ContestMinutes,
  problems: ContestProblem[], now: number, strategy?: Pick<ContestStrategy, 'goal' | 'checkpointMinutes'>): ContestSession | null {
  const session: ContestSession = { id, contestId, name: name.slice(0, 200), minutes, status: 'running',
    segments: [{ start: now, end: null }], endedAt: null, problems, evidence: [], selfSolved: [], selfUpsolved: [], revision: 0,
    ...(strategy ? { strategy: { ...strategy, acknowledged: 0, work: [] } } : {}) };
  return parseContestStore({ version: 1, sessions: [session] }) ? session : null;
}

export function contestElapsed(session: ContestSession, now: number): number {
  const elapsed = session.segments.reduce((sum, segment) => sum + Math.max(0, (segment.end ?? now) - segment.start), 0);
  return Math.min(session.minutes * 60_000, elapsed);
}

export function transitionContest(session: ContestSession, action: 'pause' | 'resume' | 'finish', now: number): ContestSession {
  if (!time(now) || session.status === 'finished') return session;
  const last = session.segments[session.segments.length - 1];
  const elapsed = contestElapsed(session, now);
  const duration = session.minutes * 60_000;
  if (session.status === 'running') {
    const prior = session.segments.slice(0, -1).reduce((n, s) => n + (s.end! - s.start), 0);
    const work = session.strategy?.work;
    const lastWork = work?.[work.length - 1];
    const latestWorkTime = lastWork ? lastWork.end ?? lastWork.start : last.start;
    const end = Math.min(last.start + duration - prior, Math.max(last.start, latestWorkTime, now));
    if (elapsed >= duration || action === 'finish' || action === 'pause') {
      const finished = elapsed >= duration || action === 'finish';
      return { ...session, ...(session.strategy && lastWork?.end === null ? { strategy: { ...session.strategy,
        work: [...session.strategy.work.slice(0, -1), { ...lastWork, end }] } } : {}), status: finished ? 'finished' : 'paused',
        segments: [...session.segments.slice(0, -1), { ...last, end }], endedAt: finished ? end : null, revision: session.revision + 1 };
    }
  } else if (action === 'finish') {
    return { ...session, status: 'finished', endedAt: Math.max(now, last.end!), revision: session.revision + 1 };
  } else if (action === 'resume' && session.segments.length < 200) {
    return { ...session, status: 'running', segments: [...session.segments, { start: Math.max(now, last.end!), end: null }], revision: session.revision + 1 };
  }
  return session;
}

/** A learner explicitly starts tracking one problem at a time. Pauses never count. */
export function focusContestProblem(session: ContestSession, key: string | null, now: number): ContestSession {
  if (!session.strategy || session.status !== 'running' || !time(now)) return session;
  if (contestElapsed(session, now) >= session.minutes * 60_000) return transitionContest(session, 'finish', now);
  if (key !== null && !session.problems.some(p => reviewKey(p.problem) === key)) return session;
  const strategy = session.strategy;
  const work = [...strategy.work];
  const last = work[work.length - 1];
  if ((last?.end === null ? last.key : null) === key) return session;
  const segment = session.segments[session.segments.length - 1];
  const prior = session.segments.slice(0, -1).reduce((n, s) => n + (s.end! - s.start), 0);
  const deadline = segment.start + session.minutes * 60_000 - prior;
  const at = Math.min(deadline, Math.max(now, segment.start, last ? last.end ?? last.start : 0));
  if (last?.end === null) work[work.length - 1] = { ...last, end: at };
  if (key !== null) {
    if (work.length >= 200) return session;
    work.push({ key, start: at, end: null });
  }
  return { ...session, strategy: { ...strategy, work }, revision: session.revision + 1 };
}

export function contestCheckpoint(session: ContestSession, now: number): number {
  const minutes = session.strategy?.checkpointMinutes ?? 0;
  if (!minutes) return 0;
  return Math.min(Math.floor((session.minutes - 1) / minutes), Math.floor(contestElapsed(session, now) / (minutes * 60_000)));
}

export function acknowledgeContestCheckpoint(session: ContestSession, now: number): ContestSession {
  if (!session.strategy || session.status !== 'running' || !time(now)) return session;
  const count = contestCheckpoint(session, now);
  return count <= session.strategy.acknowledged ? session : { ...session,
    strategy: { ...session.strategy, acknowledged: count }, revision: session.revision + 1 };
}

/** Order and time are based only on explicit tracking and observed judged results. */
export function contestStrategyReview(session: ContestSession) {
  const rows = new Map<string, { key: string; milliseconds: number; firstFocus: number; acceptedAt: number | null }>();
  for (const work of session.strategy?.work ?? []) {
    if (work.end === null) continue;
    const row = rows.get(work.key) ?? { key: work.key, milliseconds: 0, firstFocus: work.start, acceptedAt: null };
    row.milliseconds += work.end - work.start;
    rows.set(work.key, row);
  }
  for (const evidence of session.evidence) {
    if (!evidence.acceptedDuring || evidence.acceptedDuringAt === undefined) continue;
    const row = rows.get(evidence.key) ?? { key: evidence.key, milliseconds: 0, firstFocus: Infinity, acceptedAt: null };
    row.acceptedAt = evidence.acceptedDuringAt;
    rows.set(evidence.key, row);
  }
  return [...rows.values()].sort((a, b) => a.firstFocus - b.firstFocus || a.key.localeCompare(b.key));
}

/** Count problems once. A submission's second precision defines the time boundary. */
export function observeContest(session: ContestSession, submissions: readonly CFSubmission[], now: number): ContestSession {
  const current = session.status === 'running' && contestElapsed(session, now) >= session.minutes * 60_000
    ? transitionContest(session, 'finish', now) : session;
  session = current;
  const keys = new Set(session.problems.map(p => reviewKey(p.problem)));
  const evidence = new Map(session.evidence.map(e => [e.key, { ...e }]));
  const unique = new Map<number, CFSubmission>();
  for (const s of submissions) {
    if (!positive(s.id) || !time(s.creationTimeSeconds) || !time(s.creationTimeSeconds * 1000)
      || s.creationTimeSeconds > Math.floor(now / 1000)) continue;
    const key = reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index });
    if (!keys.has(key)) continue;
    const old = unique.get(s.id);
    if (!old || s.verdict === 'OK') unique.set(s.id, s);
  }
  for (const s of unique.values()) {
    const key = reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index });
    if (!keys.has(key)) continue;
    const second = s.creationTimeSeconds;
    const during = session.segments.some(segment => second >= Math.floor(segment.start / 1000)
      && (segment.end === null || second < Math.ceil(segment.end / 1000)));
    const after = session.endedAt !== null && second >= Math.ceil(session.endedAt / 1000);
    if (!during && !(after && s.verdict === 'OK')) continue;
    const e = evidence.get(key) ?? { key, attempted: false, acceptedDuring: false, acceptedAfter: false };
    if (during) {
      e.attempted = true;
      if (s.verdict === 'OK') {
        e.acceptedDuring = true;
        if (session.strategy) e.acceptedDuringAt = Math.min(e.acceptedDuringAt ?? Infinity, second * 1000);
      }
    } else if (after && s.verdict === 'OK') {
      e.acceptedAfter = true;
      if (session.strategy) e.acceptedAfterAt = Math.min(e.acceptedAfterAt ?? Infinity, second * 1000);
    }
    evidence.set(key, e);
  }
  const next = [...evidence.values()].sort((a, b) => a.key.localeCompare(b.key));
  return JSON.stringify(next) === JSON.stringify(session.evidence) ? session
    : { ...session, evidence: next, revision: session.revision + 1 };
}
