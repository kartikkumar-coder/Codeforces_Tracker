import { DIAGNOSTIC_QUESTIONS } from '@/features/practice/model/goalLearningPath';
import { CHECKPOINT_ITEMS } from '@/features/practice/study/checkpoints';
import { ALTERNATE_CHECKPOINT_ITEMS } from '@/features/practice/study/checkpointVariants';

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

export type CheckpointVariant = 'A' | 'B';
export interface CheckpointSession {
  variant: CheckpointVariant;
  startedAt: number;
  baseRevision: number;
  kind: 'first' | 'retry' | 'spaced';
}

export interface CheckpointProgress {
  version: 2;
  lastAttemptAt: number;
  lastCorrect: number;
  firstPassAt: number | null;
  lastRecallAt: number | null;
  anchorVariant: CheckpointVariant | null;
  lastVariant: CheckpointVariant;
  legacy: boolean;
  revision: number;
}

/** Stable forms keep a session reproducible while their answer positions vary by topic. */
export function getCheckpointQuestions(topicId: string, variant: CheckpointVariant = 'A'): CheckpointQuestion[] {
  const diagnostic = DIAGNOSTIC_QUESTIONS.find(q => q.topicId === topicId);
  const original = CHECKPOINT_ITEMS[topicId];
  const alternate = ALTERNATE_CHECKPOINT_ITEMS[topicId];
  if (!diagnostic || !original || !alternate) return [];
  const seed = DIAGNOSTIC_QUESTIONS.indexOf(diagnostic);
  const items = variant === 'B' ? alternate : original;
  const questions = items.map((item, index) => {
    const position = (seed + index + (variant === 'B' ? 2 : 1)) % 3;
    const options = [...item.alternatives];
    options.splice(position, 0, item.correct);
    return { prompt: item.prompt, options, correctIndex: position, explanation: item.explanation };
  });
  return variant === 'B' ? questions : [{
    prompt: diagnostic.prompt, options: diagnostic.options, correctIndex: diagnostic.correctIndex,
    explanation: diagnostic.explanation,
  }, ...questions];
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= DATE_LIMIT;
}

function validVariant(value: unknown): value is CheckpointVariant {
  return value === 'A' || value === 'B';
}

function otherVariant(variant: CheckpointVariant): CheckpointVariant {
  return variant === 'A' ? 'B' : 'A';
}

/** Reject malformed state rather than overwriting it with a new checkpoint. */
export function parseCheckpointProgress(value: unknown): CheckpointProgress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if ((data.version !== 1 && data.version !== 2) || !validTime(data.lastAttemptAt) || !Number.isInteger(data.lastCorrect)
    || typeof data.lastCorrect !== 'number' || data.lastCorrect < 0 || data.lastCorrect > 3
    || !(data.firstPassAt === null || validTime(data.firstPassAt))
    || !(data.lastRecallAt === null || validTime(data.lastRecallAt))) return null;
  if ((data.firstPassAt !== null && data.firstPassAt > data.lastAttemptAt)
    || (data.lastRecallAt !== null && (data.firstPassAt === null
      || data.lastRecallAt < data.firstPassAt + CHECKPOINT_FIRST_REVIEW_MS || data.lastRecallAt > data.lastAttemptAt))
    || (data.lastCorrect < 3 && (data.firstPassAt !== null || data.lastRecallAt !== null))
    || (data.lastCorrect === 3 && data.firstPassAt === null)) return null;
  if (data.version === 1) {
    // The original form was always A. Preserve its schedule without claiming an alternate-form recall.
    return { version: 2, lastAttemptAt: data.lastAttemptAt, lastCorrect: data.lastCorrect,
      firstPassAt: data.firstPassAt, lastRecallAt: data.lastRecallAt,
      anchorVariant: data.firstPassAt === null ? null : 'A', lastVariant: 'A', legacy: true, revision: 0 };
  }
  if (!validVariant(data.lastVariant) || typeof data.legacy !== 'boolean'
    || typeof data.revision !== 'number' || !Number.isSafeInteger(data.revision) || data.revision < 0
    || !(data.anchorVariant === null || validVariant(data.anchorVariant))
    || ((data.firstPassAt === null) !== (data.anchorVariant === null))) return null;
  return { version: 2, lastAttemptAt: data.lastAttemptAt, lastCorrect: data.lastCorrect,
    firstPassAt: data.firstPassAt, lastRecallAt: data.lastRecallAt,
    anchorVariant: data.anchorVariant, lastVariant: data.lastVariant, legacy: data.legacy, revision: data.revision };
}

/** Choose at the start, then keep this form fixed even if the due time passes mid-check. */
export function selectCheckpointSession(progress: CheckpointProgress | null, now: number): CheckpointSession {
  const due = checkpointNextDue(progress);
  const baseRevision = progress?.revision ?? 0;
  if (!progress) return { variant: 'A', startedAt: now, baseRevision, kind: 'first' };
  if (due === null || !progress.anchorVariant) return { variant: progress.lastVariant, startedAt: now, baseRevision, kind: 'retry' };
  if (now >= due) return { variant: otherVariant(progress.anchorVariant), startedAt: now, baseRevision, kind: 'spaced' };
  return { variant: progress.anchorVariant, startedAt: now, baseRevision, kind: 'retry' };
}

/** Only a different form started after the due time can advance the spaced schedule. */
export function recordCheckpoint(previous: CheckpointProgress | null, correct: number, now: number,
  session = selectCheckpointSession(previous, now)): CheckpointProgress | null {
  if (!validTime(now) || !Number.isInteger(correct) || correct < 0 || correct > 3
    || !validVariant(session.variant) || !validTime(session.startedAt) || session.startedAt > now
    || session.baseRevision !== (previous?.revision ?? 0) || (previous?.revision ?? 0) >= Number.MAX_SAFE_INTEGER
    || (previous && session.startedAt < previous.lastAttemptAt)) return previous;
  const revision = (previous?.revision ?? 0) + 1;
  if (correct < 3) return { version: 2, lastAttemptAt: now, lastCorrect: correct, firstPassAt: null, lastRecallAt: null,
    anchorVariant: null, lastVariant: session.variant, legacy: previous?.legacy ?? false, revision };
  const firstPassAt = previous?.firstPassAt ?? now;
  const lastRecallAt = previous?.lastRecallAt ?? null;
  const dueAt = lastRecallAt === null ? firstPassAt + CHECKPOINT_FIRST_REVIEW_MS : lastRecallAt + CHECKPOINT_REPEAT_REVIEW_MS;
  const spaced = previous?.anchorVariant != null && session.variant !== previous.anchorVariant && session.startedAt >= dueAt;
  return { version: 2, lastAttemptAt: now, lastCorrect: 3, firstPassAt,
    lastRecallAt: spaced ? now : lastRecallAt, anchorVariant: spaced ? session.variant : previous?.anchorVariant ?? session.variant,
    lastVariant: session.variant, legacy: previous?.legacy ?? false, revision };
}

export function checkpointNextDue(progress: CheckpointProgress | null): number | null {
  if (progress?.firstPassAt == null) return null;
  return progress.lastRecallAt === null ? progress.firstPassAt + CHECKPOINT_FIRST_REVIEW_MS
    : progress.lastRecallAt + CHECKPOINT_REPEAT_REVIEW_MS;
}

export function checkpointStorageKey(learningKey: string, topicId: string): string {
  return learningKey + ':checkpoint-v2:' + topicId;
}

export function legacyCheckpointStorageKey(learningKey: string, topicId: string): string {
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
    let raw = window.localStorage.getItem(key);
    // Read the original key only when no v2 copy exists. Never rewrite the old key during a read.
    const legacyKey = key.replace(/:checkpoint-v2:([^:]+)$/, ':checkpoint-v1:$1');
    if (raw === null && legacyKey !== key) raw = window.localStorage.getItem(legacyKey);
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
export function saveCheckpoint(key: string, previous: CheckpointProgress | null, correct: number, now: number, session?: CheckpointSession):
  { progress: CheckpointProgress | null; error: string | null } {
  const saved = readCheckpoint(key);
  const savedIsNewer = saved.progress && (!previous || saved.progress.lastAttemptAt > previous.lastAttemptAt
    || (saved.progress.lastAttemptAt === previous.lastAttemptAt && saved.progress.revision >= previous.revision));
  const latest = savedIsNewer ? saved.progress : previous;
  const attempt = session ?? selectCheckpointSession(latest, now);
  if (attempt.baseRevision !== (latest?.revision ?? 0)
    || (latest && (now < latest.lastAttemptAt || attempt.startedAt < latest.lastAttemptAt))) {
    return { progress: latest, error: 'A newer checkpoint exists. Your result was not saved.' };
  }
  if (latest?.revision === Number.MAX_SAFE_INTEGER) {
    return { progress: latest, error: 'This checkpoint cannot be updated safely. Saved data was left untouched.' };
  }
  if (!validTime(now) || !validTime(attempt.startedAt) || attempt.startedAt > now || !validVariant(attempt.variant)
    || !Number.isInteger(correct) || correct < 0 || correct > 3) {
    return { progress: latest, error: 'This checkpoint result could not be saved.' };
  }
  const progress = recordCheckpoint(latest, correct, now, attempt);
  if (!progress || saved.error) return { progress, error: saved.error ?? 'This result could not be saved.' };
  try {
    window.localStorage.setItem(key, JSON.stringify(progress));
    window.dispatchEvent(new Event(CHECKPOINT_UPDATED_EVENT));
    return { progress, error: null };
  } catch {
    return { progress, error: 'Checkpoint storage is unavailable. Results are kept in this tab only.' };
  }
}
