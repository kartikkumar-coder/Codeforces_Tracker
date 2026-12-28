import { parseOpportunityStore, type Opportunity, type OpportunityStore } from '@/features/practice/model/opportunityPlanner';
import { normalizeBackupProfile, type BackupProfile } from '@/features/practice/model/trainingBackup';

export const OPPORTUNITY_BACKUP_LIMIT = 256 * 1024;
const FORMAT = 'cf-tracker-opportunities';
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const keysOnly = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const control = (value: string) => Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
type Result<T> = { value: T; error: null } | { value: null; error: string };

export interface OpportunityBackup {
  format: typeof FORMAT;
  version: 1;
  exportedAt: number;
  profile: BackupProfile;
  store: OpportunityStore;
}

function validatedStore(value: unknown): OpportunityStore | null {
  const parsed = parseOpportunityStore(value);
  if (!parsed || !object(value) || !keysOnly(value, ['version', 'opportunities'])) return null;
  for (const item of parsed.opportunities) {
    if (!keysOnly(item as unknown as Record<string, unknown>, ['id', 'revision', 'title', 'url', 'deadline', 'deadlineTime', 'deadlineUtcOffset', 'topicId', 'steps', 'receipt'])
      || control(item.id) || control(item.title)
      || (item.receipt && !keysOnly(item.receipt, ['currency', 'minorUnits']))) return null;
  }
  return parsed;
}

export function createOpportunityBackup(profile: BackupProfile, store: OpportunityStore, now: number): Result<string> {
  const identity = normalizeBackupProfile(profile);
  const parsed = validatedStore(store);
  if (!identity || !parsed || !Number.isSafeInteger(now) || now < 0 || now > 8_640_000_000_000_000) {
    return { value: null, error: 'The current opportunity plans could not be backed up safely.' };
  }
  const text = JSON.stringify({ format: FORMAT, version: 1, exportedAt: now, profile: identity, store: parsed }, null, 2);
  if (new TextEncoder().encode(text).byteLength > OPPORTUNITY_BACKUP_LIMIT) {
    return { value: null, error: 'The backup exceeds the 256 KB limit.' };
  }
  return { value: text, error: null };
}

export function parseOpportunityBackup(text: string, profile: BackupProfile): Result<OpportunityBackup> {
  if (text.length > OPPORTUNITY_BACKUP_LIMIT || new TextEncoder().encode(text).byteLength > OPPORTUNITY_BACKUP_LIMIT) {
    return { value: null, error: 'The backup exceeds the 256 KB limit.' };
  }
  const identity = normalizeBackupProfile(profile);
  if (!identity) return { value: null, error: 'The current profile could not be identified safely.' };
  let data: unknown;
  try { data = JSON.parse(text) as unknown; } catch { return { value: null, error: 'The file is not valid JSON.' }; }
  if (!object(data) || !keysOnly(data, ['format', 'version', 'exportedAt', 'profile', 'store'])
    || data.format !== FORMAT || data.version !== 1 || typeof data.exportedAt !== 'number'
    || !Number.isSafeInteger(data.exportedAt) || data.exportedAt < 0 || data.exportedAt > 8_640_000_000_000_000
    || !object(data.profile) || !keysOnly(data.profile, ['accountId', 'handle'])
    || !(data.profile.accountId === null || typeof data.profile.accountId === 'string') || typeof data.profile.handle !== 'string') {
    return { value: null, error: 'This is not a supported opportunity backup.' };
  }
  const source = normalizeBackupProfile({ accountId: data.profile.accountId, handle: data.profile.handle });
  if (!source || source.accountId !== identity.accountId || source.handle !== identity.handle) {
    return { value: null, error: 'This backup belongs to a different account or Codeforces profile.' };
  }
  const store = validatedStore(data.store);
  if (!store) return { value: null, error: 'The backup contains invalid opportunity plans. Nothing was changed.' };
  return { value: { format: FORMAT, version: 1, exportedAt: data.exportedAt, profile: source, store }, error: null };
}

function samePlan(a: Opportunity, b: Opportunity): boolean {
  return a.title === b.title && a.url === b.url && a.deadline === b.deadline
    && a.deadlineTime === b.deadlineTime && a.deadlineUtcOffset === b.deadlineUtcOffset && (a.topicId ?? null) === (b.topicId ?? null)
    && [...a.steps].sort().join(',') === [...b.steps].sort().join(',')
    && (a.receipt?.currency ?? null) === (b.receipt?.currency ?? null)
    && (a.receipt?.minorUnits ?? null) === (b.receipt?.minorUnits ?? null);
}

/** Add new plans only. An existing ID or organizer URL always wins. */
export function previewOpportunityBackup(current: OpportunityStore, backup: OpportunityBackup):
  Result<{ merged: OpportunityStore; added: number; duplicates: number; conflicts: number; atCapacity: number }> {
  if (!validatedStore(current) || !validatedStore(backup.store)) {
    return { value: null, error: 'The current plans or backup could not be validated. Nothing was changed.' };
  }
  const merged: OpportunityStore = { version: 1, opportunities: [...current.opportunities] };
  let added = 0, duplicates = 0, conflicts = 0, atCapacity = 0;
  for (const incoming of backup.store.opportunities) {
    const byId = merged.opportunities.find(item => item.id === incoming.id);
    const byUrl = merged.opportunities.find(item => item.url === incoming.url);
    if (byId || byUrl) {
      if ((!byId || byId === byUrl) && byUrl && samePlan(byUrl, incoming)) duplicates++;
      else conflicts++;
    } else if (merged.opportunities.length >= 20) atCapacity++;
    else { merged.opportunities.push({ ...incoming, revision: 0 }); added++; }
  }
  return { value: { merged, added, duplicates, conflicts, atCapacity }, error: null };
}
