import { emptyTrainingState, parseTrainingState, type MistakeEntry } from '@/features/practice/model/trainingStore';

interface JournalDraft {
  entry: MistakeEntry;
  baseline: MistakeEntry | null;
}

function key(profileKey: string) {
  return 'cf-tracker-journal-draft-v1:' + encodeURIComponent(profileKey);
}

function parseEntry(value: unknown): MistakeEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.note !== 'string' || entry.note.length > 2000) return null;
  const parsed = parseTrainingState({ ...emptyTrainingState(), journal: [{ ...entry, note: entry.note || ' ' }] });
  return parsed ? { ...parsed.journal[0], note: entry.note } : null;
}

export function readJournalDraft(profileKey: string): JournalDraft | null {
  try {
    const raw = window.sessionStorage.getItem(key(profileKey));
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown>;
    const entry = parseEntry(value.entry);
    const baseline = value.baseline === null ? null : parseEntry(value.baseline);
    if (!entry || (value.baseline !== null && !baseline) || (baseline && baseline.id !== entry.id)) return null;
    return { entry, baseline };
  } catch { return null; }
}

/** Drafts stay in this tab and are removed when saved or cancelled. */
export function writeJournalDraft(profileKey: string, draft: JournalDraft | null): void {
  try {
    if (draft) window.sessionStorage.setItem(key(profileKey), JSON.stringify(draft));
    else window.sessionStorage.removeItem(key(profileKey));
  } catch {
    // The editor remains usable when session storage is unavailable.
  }
}
