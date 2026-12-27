import { reviewKey } from '@/features/practice/model/reviewScheduler';
import type { ContestSession } from '@/features/practice/model/contestTraining';
import type { TrainingState } from '@/features/practice/model/trainingStore';
import type { CFContest, CFSubmission } from '@/shared/types';

const FINAL = new Set(['OK', 'PARTIAL', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR',
  'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'IDLENESS_LIMIT_EXCEEDED', 'CHALLENGED']);

/** Local calendar boundaries remain correct across daylight-saving transitions. */
export function localWeek(now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const days = Array.from({ length: 8 }, (_, i) => {
    const day = new Date(start);
    day.setDate(day.getDate() + i);
    return day.getTime();
  });
  return { start: days[0], end: days[7], days };
}

interface WeeklyInputs {
  now: number; training: TrainingState; sessions: readonly ContestSession[];
  submissions: readonly CFSubmission[]; contests: readonly CFContest[];
}

export function weeklyDashboard({ now, training, sessions, submissions, contests }: WeeklyInputs) {
  const week = localWeek(now);
  const byId = new Map<number, CFSubmission>();
  for (const s of submissions) {
    const time = s.creationTimeSeconds * 1000;
    const key = reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index });
    if (!Number.isSafeInteger(s.id) || s.id <= 0 || !Number.isSafeInteger(time) || time < week.start || time > now
      || !key || s.problem.type !== 'PROGRAMMING' || !FINAL.has(s.verdict)) continue;
    const old = byId.get(s.id);
    if (!old || (s.verdict === 'OK' && old.verdict !== 'OK')) byId.set(s.id, s);
  }
  const judged = [...byId.values()].sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds || b.id - a.id);
  const accepted = new Set<string>();
  for (const s of judged) if (s.verdict === 'OK') {
    accepted.add(reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index }));
  }
  const days = week.days.slice(0, 7).map((start, i) => ({ start,
    submissions: judged.filter(s => s.creationTimeSeconds * 1000 >= start && s.creationTimeSeconds * 1000 < week.days[i + 1]).length,
  }));
  const reviews = [...training.cards].filter(c => c.dueAt < week.end && (!('pausedAt' in c) || c.pausedAt == null))
    .sort((a, b) => a.dueAt - b.dueAt || reviewKey(a.problem).localeCompare(reviewKey(b.problem)));
  const plans = sessions.filter(s => s.status !== 'finished');
  const upcoming = contests.filter(c => c.phase === 'BEFORE' && c.startTimeSeconds * 1000 >= now
    && c.startTimeSeconds * 1000 < week.end).sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.id - b.id);
  // Timer segments record contest time only. Other study time is not measured here.
  const intervals = sessions.flatMap(s => {
    let remaining = s.minutes * 60_000;
    return s.segments.flatMap(segment => {
      const duration = Math.min(remaining, Math.max(0, Math.min(segment.end ?? now, now) - segment.start));
      remaining -= duration;
      const end = Math.min(segment.start + duration, week.end);
      const start = Math.max(segment.start, week.start);
      return end > start ? [{ start, end }] : [];
    });
  }).sort((a, b) => a.start - b.start);
  let timedMs = 0;
  let previousEnd = week.start;
  for (const { start, end } of intervals) {
    timedMs += Math.max(0, end - Math.max(start, previousEnd));
    previousEnd = Math.max(previousEnd, end);
  }
  return { week, days, judged, accepted: accepted.size, reviews, plans, upcoming, timedMs };
}
