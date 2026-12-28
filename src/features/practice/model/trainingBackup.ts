import { reviewCycleKey } from '@/features/practice/model/reviewHistory';
import { reviewKey } from '@/features/practice/model/reviewScheduler';
import { emptyTrainingState, mergeTrainingProgress, parseTrainingState, type TrainingState } from '@/features/practice/model/trainingStore';

export const TRAINING_BACKUP_LIMIT = 2 * 1024 * 1024;
const FORMAT = 'cf-tracker-practice-training';
const DATE_LIMIT = 8_640_000_000_000_000;

export interface BackupProfile { accountId: string | null; handle: string }
export interface TrainingBackup {
  format: typeof FORMAT;
  version: 1;
  exportedAt: number;
  profile: BackupProfile;
  training: Pick<TrainingState, 'cards' | 'journal' | 'plan' | 'reviewHistory'>;
}
export interface BackupPreview {
  cardsAdded: number;
  journalAdded: number;
  reviewsAdded: number;
  existingKept: number;
  conflictingKept: number;
  dismissedSkipped: number;
  olderReviewsSkipped: number;
  hasArchivedPlan: boolean;
}
type Result<T> = { value: T; error: null } | { value: null; error: string };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const hasControl = (value: string) => Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
const validTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= DATE_LIMIT;

export function normalizeBackupProfile(profile: BackupProfile): BackupProfile | null {
  const { accountId } = profile;
  const handle = typeof profile.handle === 'string' ? profile.handle.trim().toLowerCase() : null;
  if (handle === null || handle.length > 64 || hasControl(handle)
    || (accountId !== null && (typeof accountId !== 'string' || !accountId.length || accountId.length > 128
      || accountId !== accountId.trim() || hasControl(accountId) || !handle))) return null;
  return { accountId, handle };
}

function sameProfile(a: BackupProfile, b: BackupProfile) {
  return a.accountId === b.accountId && a.handle === b.handle;
}

// Compare JSON values independent of property order. Undefined object fields are omitted as in a file.
function canonical(value: unknown): string {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : object(v)
    ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sort(v[k])])) : v;
  return JSON.stringify(sort(value));
}

function trainingFromBackup(value: unknown): TrainingState | null {
  try {
    if (!object(value) || !Array.isArray(value.cards) || !Array.isArray(value.journal) || !('plan' in value)
      || Object.keys(value).some(key => !['cards', 'journal', 'plan', 'reviewHistory'].includes(key))) return null;
    const candidate = { ...emptyTrainingState(), cards: value.cards, journal: value.journal, plan: value.plan,
      ...('reviewHistory' in value ? { reviewHistory: value.reviewHistory } : {}) };
    const parsed = parseTrainingState(candidate);
    // The store parser normalizes some malformed optional fields and duplicate records.
    // A backup must round-trip without silently dropping or changing any supplied data.
    if (!parsed || canonical(parsed.cards) !== canonical(value.cards) || canonical(parsed.journal) !== canonical(value.journal)
      || canonical(parsed.plan) !== canonical(value.plan)
      || canonical(parsed.reviewHistory ?? null) !== canonical(value.reviewHistory ?? null)) return null;
    if (parsed.plan && (!Number.isSafeInteger(parsed.plan.target) || parsed.plan.target < 800 || parsed.plan.target > 10000)) return null;
    return parsed;
  } catch { return null; }
}

export function createTrainingBackup(profile: BackupProfile, state: TrainingState, now: number): Result<string> {
  try {
    const identity = normalizeBackupProfile(profile);
    const parsed = parseTrainingState(state);
    if (!identity || !parsed || canonical(parsed) !== canonical(state) || !validTime(now)) {
      return { value: null, error: 'The current training data could not be backed up safely.' };
    }
    const training = { cards: parsed.cards, journal: parsed.journal, plan: parsed.plan,
      ...(parsed.reviewHistory ? { reviewHistory: parsed.reviewHistory } : {}) };
    const backup: TrainingBackup = { format: FORMAT, version: 1, exportedAt: now, profile: identity, training };
    const text = JSON.stringify(backup, null, 2);
    if (new TextEncoder().encode(text).byteLength > TRAINING_BACKUP_LIMIT) {
      return { value: null, error: 'This training backup exceeds the 2 MB limit.' };
    }
    if (!trainingFromBackup(training)) return { value: null, error: 'The current training data could not be backed up safely.' };
    return { value: text, error: null };
  } catch {
    return { value: null, error: 'The current training data could not be backed up safely.' };
  }
}

export function parseTrainingBackup(text: string, profile: BackupProfile): Result<TrainingBackup> {
  if (text.length > TRAINING_BACKUP_LIMIT || new TextEncoder().encode(text).byteLength > TRAINING_BACKUP_LIMIT) {
    return { value: null, error: 'The backup exceeds the 2 MB limit.' };
  }
  const identity = normalizeBackupProfile(profile);
  if (!identity) return { value: null, error: 'The current profile could not be identified safely.' };
  let data: unknown;
  try { data = JSON.parse(text) as unknown; } catch { return { value: null, error: 'The file is not valid JSON.' }; }
  if (!object(data) || data.format !== FORMAT || data.version !== 1 || !validTime(data.exportedAt)
    || !object(data.profile) || !(data.profile.accountId === null || typeof data.profile.accountId === 'string')
    || typeof data.profile.handle !== 'string') return { value: null, error: 'This is not a supported Practice training backup.' };
  const source = normalizeBackupProfile({ accountId: data.profile.accountId, handle: data.profile.handle });
  if (!source || !sameProfile(identity, source)) return { value: null, error: 'This backup belongs to a different account or Codeforces profile.' };
  const training = trainingFromBackup(data.training);
  if (!training) return { value: null, error: 'The backup contains invalid training data. Nothing was changed.' };
  return { value: { format: FORMAT, version: 1, exportedAt: data.exportedAt, profile: source,
    training: { cards: training.cards, journal: training.journal, plan: training.plan,
      ...(training.reviewHistory ? { reviewHistory: training.reviewHistory } : {}) } }, error: null };
}

/** Merge only additions. Existing local records, settings, plan and dismissed cards always win. */
export function previewTrainingBackup(current: TrainingState, backup: TrainingBackup):
  Result<{ merged: TrainingState; summary: BackupPreview }> {
  const incoming: TrainingState = { ...emptyTrainingState(), ...backup.training, dismissed: [] };
  const merged = mergeTrainingProgress(current, incoming);
  const localCards = new Map(current.cards.map(c => [reviewKey(c.problem), c]));
  const localJournal = new Map(current.journal.map(e => [e.id, e]));
  const localReviews = new Map((current.reviewHistory?.events ?? []).map(e => [reviewCycleKey(e), e]));
  const mergedCards = new Set(merged.cards.map(c => reviewKey(c.problem)));
  const mergedJournal = new Set(merged.journal.map(e => e.id));
  const mergedReviews = new Set((merged.reviewHistory?.events ?? []).map(reviewCycleKey));
  // The bounded review history merger can evict old events. Never evict local evidence on restore.
  if ([...localCards.keys()].some(k => !mergedCards.has(k)) || [...localJournal.keys()].some(k => !mergedJournal.has(k))
    || [...localReviews.keys()].some(k => !mergedReviews.has(k))) {
    return { value: null, error: 'This merge would remove existing local records. Nothing was changed.' };
  }
  const summary: BackupPreview = { cardsAdded: 0, journalAdded: 0, reviewsAdded: 0, existingKept: 0,
    conflictingKept: 0, dismissedSkipped: 0, olderReviewsSkipped: 0, hasArchivedPlan: !!backup.training.plan };
  const keep = (local: unknown, imported: unknown) => {
    summary.existingKept++;
    if (canonical(local) !== canonical(imported)) summary.conflictingKept++;
  };
  for (const card of incoming.cards) {
    const key = reviewKey(card.problem);
    const local = localCards.get(key);
    if (local) keep(local, card);
    else if (!mergedCards.has(key)) summary.dismissedSkipped++;
    else summary.cardsAdded++;
  }
  for (const entry of incoming.journal) {
    const local = localJournal.get(entry.id);
    if (local) keep(local, entry);
    else if (mergedJournal.has(entry.id)) summary.journalAdded++;
  }
  for (const event of incoming.reviewHistory?.events ?? []) {
    const key = reviewCycleKey(event);
    const local = localReviews.get(key);
    if (local) keep(local, event);
    else if (mergedReviews.has(key)) summary.reviewsAdded++;
    else summary.olderReviewsSkipped++;
  }
  // Keep the local tracking boundary when possible. An older backup cannot establish
  // continuous local coverage. Bounded history may still advance the boundary.
  if (!summary.reviewsAdded) merged.reviewHistory = current.reviewHistory;
  else if (current.reviewHistory && merged.reviewHistory) {
    merged.reviewHistory = { ...merged.reviewHistory, since: Math.max(current.reviewHistory.since, merged.reviewHistory.since) };
  }
  return { value: { merged, summary }, error: null };
}
