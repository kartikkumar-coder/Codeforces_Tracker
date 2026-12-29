import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { matchesTopic } from '@/features/practice/model/learning';
import { reviewKey, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import type { MistakeCategory, TrainingState } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

const DIFFICULT = new Set(['PARTIAL', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR',
  'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'IDLENESS_LIMIT_EXCEEDED']);

export interface WeeklyReflection {
  topicId: string;
  problem?: ReviewProblem;
  source: 'journal' | 'judged';
  category?: MistakeCategory;
}

/** Suggest one reflection from this week's evidence without inferring a skill deficit. */
export function weeklyReflection(
  start: number, now: number, journal: TrainingState['journal'], judged: readonly CFSubmission[],
  preferredTopic?: string | null,
): WeeklyReflection | null {
  const entry = journal.filter(item => !item.resolved && item.updatedAt >= start && item.updatedAt <= now
    && PRACTICE_TOPICS.some(topic => topic.id === item.topicId))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))[0];
  if (entry) return { topicId: entry.topicId, problem: entry.problem, source: 'journal', category: entry.category };

  const accepted = new Set(judged.filter(s => s.verdict === 'OK').map(s =>
    reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index })));
  const recent = [...judged].sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds || b.id - a.id);
  for (const submission of recent) {
    const contestId = submission.contestId ?? submission.problem.contestId ?? 0;
    const key = reviewKey({ contestId, index: submission.problem.index });
    const time = submission.creationTimeSeconds * 1000;
    if (!key || !Number.isSafeInteger(time) || submission.problem.type !== 'PROGRAMMING'
      || accepted.has(key) || !DIFFICULT.has(submission.verdict) || time < start || time > now) continue;
    const topics = PRACTICE_TOPICS.filter(topic => matchesTopic(submission.problem, topic, contestId));
    const topic = topics.find(item => item.id === preferredTopic) ?? topics[0];
    if (topic) return { topicId: topic.id, source: 'judged', problem: {
      contestId, index: submission.problem.index, name: submission.problem.name,
      ...(submission.problem.rating == null ? {} : { rating: submission.problem.rating }),
    } };
  }
  return null;
}