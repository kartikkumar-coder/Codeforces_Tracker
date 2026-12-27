import { DIAGNOSTIC_QUESTIONS } from '@/features/practice/model/goalLearningPath';
import { CHECKPOINT_ITEMS } from '@/features/practice/study/checkpoints';

export const CHECKPOINT_FIRST_REVIEW_MS = 86_400_000;
export const CHECKPOINT_REPEAT_REVIEW_MS = 7 * CHECKPOINT_FIRST_REVIEW_MS;
export const CHECKPOINT_UPDATED_EVENT = 'cf-tracker-checkpoint-updated';
const DATE_LIMIT = 8_640_000_000_000_000;

export interface CheckpointQuestion {
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
}

export interface CheckpointProgress {
  version: 1;
  lastAttemptAt: number;
  lastCorrect: number;
  firstPassAt: number | null;
  lastRecallAt: number | null;
}

/** Fixed topic-specific questions. The application and boundary answers are rotated by topic. */
export function getCheckpointQuestions(topicId: string): CheckpointQuestion[] {
  const diagnostic = DIAGNOSTIC_QUESTIONS.find(q => q.topicId === topicId);
  const items = CHECKPOINT_ITEMS[topicId];
  if (!diagnostic || !items) return [];
  const seed = DIAGNOSTIC_QUESTIONS.indexOf(diagnostic);
  return [{
    prompt: diagnostic.prompt, options: diagnostic.options, correctIndex: diagnostic.correctIndex,
    explanation: diagnostic.explanation,
  }, ...items.map((item, index) => {
    const position = (seed + index + 1) % 3;
    const options = [...item.alternatives];
    options.splice(position, 0, item.correct);
    return { prompt: item.prompt, options, correctIndex: position, explanation: item.explanation };
  })];
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= DATE_LIMIT;
}

/** Reject malformed state rather than overwriting it with a new checkpoint. */
export function parseCheckpointProgress(value: unknown): CheckpointProgress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (data.version !== 1 || !validTime(data.lastAttemptAt) || !Number.isInteger(data.lastCorrect)
    || typeof data.lastCorrect !== 'number' || data.lastCorrect < 0 || data.lastCorrect > 3
    || !(data.firstPassAt === null || validTime(data.firstPassAt))
    || !(data.lastRecallAt === null || validTime(data.lastRecallAt))) return null;
  if ((data.firstPassAt !== null && data.firstPassAt > data.lastAttemptAt)
    || (data.lastRecallAt !== null && (data.firstPassAt === null
      || data.lastRecallAt < data.firstPassAt + CHECKPOINT_FIRST_REVIEW_MS || data.lastRecallAt > data.lastAttemptAt))
    || (data.lastCorrect < 3 && (data.firstPassAt !== null || data.lastRecallAt !== null))
    || (data.lastCorrect === 3 && data.firstPassAt === null)) return null;
  return { version: 1, lastAttemptAt: data.lastAttemptAt, lastCorrect: data.lastCorrect,
    firstPassAt: data.firstPassAt, lastRecallAt: data.lastRecallAt };
}

/** A quick retry can reinforce learning but cannot count as a spaced recall. */
export function recordCheckpoint(previous: CheckpointProgress | null, correct: number, now: number): CheckpointProgress | null {
  if (!validTime(now) || !Number.isInteger(correct) || correct < 0 || correct > 3
    || (previous && now < previous.lastAttemptAt)) return previous;
  if (correct < 3) return { version: 1, lastAttemptAt: now, lastCorrect: correct, firstPassAt: null, lastRecallAt: null };
  const firstPassAt = previous?.firstPassAt ?? now;
  const lastRecallAt = previous?.lastRecallAt ?? null;
  const dueAt = lastRecallAt === null ? firstPassAt + CHECKPOINT_FIRST_REVIEW_MS : lastRecallAt + CHECKPOINT_REPEAT_REVIEW_MS;
  return { version: 1, lastAttemptAt: now, lastCorrect: 3, firstPassAt,
    lastRecallAt: now >= dueAt ? now : lastRecallAt };
}

export function checkpointNextDue(progress: CheckpointProgress | null): number | null {
  if (progress?.firstPassAt == null) return null;
  return progress.lastRecallAt === null ? progress.firstPassAt + CHECKPOINT_FIRST_REVIEW_MS
    : progress.lastRecallAt + CHECKPOINT_REPEAT_REVIEW_MS;
}

export function checkpointStorageKey(learningKey: string, topicId: string): string {
  return learningKey + ':checkpoint-v1:' + topicId;
}

export interface CheckpointSuggestion { topicId: string; kind: 'review' | 'due'; at: number }

/** Rank only actionable local evidence. A passing check is due after its spacing interval. */
export function getCheckpointSuggestions(entries: ReadonlyMap<string, CheckpointProgress>, now: number,
  skipped: readonly string[] = []): CheckpointSuggestion[] {
  if (!validTime(now)) return [];
  const result: CheckpointSuggestion[] = [];
  for (const [topicId, progress] of entries) {
    if (skipped.includes(topicId) || progress.lastAttemptAt > now) continue;
    const due = checkpointNextDue(progress);
    if (progress.lastCorrect < 3) result.push({ topicId, kind: 'review', at: progress.lastAttemptAt });
    else if (due !== null && due <= now) result.push({ topicId, kind: 'due', at: due });
  }
  return result.sort((a, b) => Number(a.kind === 'due') - Number(b.kind === 'due') || a.at - b.at || a.topicId.localeCompare(b.topicId));
}

export function readCheckpoint(key: string): { progress: CheckpointProgress | null; error: string | null } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { progress: null, error: null };
    let value: unknown;
    try { value = JSON.parse(raw) as unknown; }
    catch { return { progress: null, error: 'Saved checkpoint data is unreadable and has been left untouched.' }; }
    const progress = parseCheckpointProgress(value);
    return progress ? { progress, error: null } : { progress: null, error: 'Saved checkpoint data is unreadable and has been left untouched.' };
  } catch {
    return { progress: null, error: 'Checkpoint storage is unavailable or unreadable. Results can be used in this tab.' };
  }
}

/** Read the latest copy before writing to preserve a newer attempt from another tab. */
export function saveCheckpoint(key: string, previous: CheckpointProgress | null, correct: number, now: number):
  { progress: CheckpointProgress | null; error: string | null } {
  const saved = readCheckpoint(key);
  const latest = saved.progress && (!previous || saved.progress.lastAttemptAt >= previous.lastAttemptAt) ? saved.progress : previous;
  if (latest && now < latest.lastAttemptAt) return { progress: latest, error: 'A newer checkpoint exists. Your result was not saved.' };
  const progress = recordCheckpoint(latest, correct, now);
  if (!progress || saved.error) return { progress, error: saved.error ?? 'This result could not be saved.' };
  try {
    window.localStorage.setItem(key, JSON.stringify(progress));
    window.dispatchEvent(new Event(CHECKPOINT_UPDATED_EVENT));
    return { progress, error: null };
  } catch {
    return { progress, error: 'Checkpoint storage is unavailable. Results are kept in this tab only.' };
  }
}
