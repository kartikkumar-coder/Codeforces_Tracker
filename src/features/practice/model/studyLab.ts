import type { TransferTopic } from '@/features/practice/model/transferTask';
import labCases from '@/features/practice/study/labCases.json';
import { readLocalRecordStatus } from '@/features/solve/model/localRecords';
import { starterSource, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';

export type RunnableLabTopic = keyof typeof labCases;
export type LabDraftTopic = RunnableLabTopic | `transfer-${TransferTopic}`;

export function labDraftKey(scope: string, topic: LabDraftTopic, language: SolutionLanguage): string {
  return `cf-tracker-study-lab-v2:${encodeURIComponent(scope)}:${topic}:${language}`;
}

export function readLabDraft(scope: string, topic: LabDraftTopic, language: SolutionLanguage): { source: string; readable: boolean } {
  const record = readLocalRecordStatus(labDraftKey(scope, topic, language));
  const source = record.value.source;
  return {
    source: typeof source === 'string' ? source : starterSource(language),
    readable: record.readable && (source === undefined || typeof source === 'string'),
  };
}

/** Unassigned drafts are never loaded automatically into a profile. */
export function readLegacyLabDraft(topic: RunnableLabTopic, language: SolutionLanguage): string | null {
  const record = readLocalRecordStatus(`cf-tracker-study-lab:${topic}:${language}`);
  return record.readable && typeof record.value.source === 'string' ? record.value.source : null;
}

export type LabSaveStatus = 'saved' | 'unsaved' | 'conflict';
type HeldDraft = { source: string; base: string; status: Exclude<LabSaveStatus, 'saved'> };
const heldDrafts = new Map<string, HeldDraft>();

function warnAboutHeldDrafts(event: BeforeUnloadEvent): void {
  event.preventDefault();
  event.returnValue = '';
}

function updateWarning(): void {
  if (heldDrafts.size) window.addEventListener('beforeunload', warnAboutHeldDrafts);
  else window.removeEventListener('beforeunload', warnAboutHeldDrafts);
}

export function openLabDraft(scope: string, topic: LabDraftTopic, language: SolutionLanguage) {
  const held = heldDrafts.get(labDraftKey(scope, topic, language));
  if (held) return { ...held, readable: true };
  const draft = readLabDraft(scope, topic, language);
  return { ...draft, base: draft.source, status: 'saved' as LabSaveStatus };
}

/** Check the saved version before writing so another tab's code is not silently replaced. */
export function saveLabDraft(scope: string, topic: LabDraftTopic, language: SolutionLanguage, source: string, base: string,
  replace = false): LabSaveStatus {
  const key = labDraftKey(scope, topic, language);
  const current = readLabDraft(scope, topic, language);
  if (!replace && (!current.readable || current.source !== base)) {
    heldDrafts.set(key, { source, base, status: 'conflict' });
    updateWarning();
    return 'conflict';
  }
  try {
    window.localStorage.setItem(key, JSON.stringify({ source }));
    heldDrafts.delete(key);
    updateWarning();
    return 'saved';
  } catch {
    heldDrafts.set(key, { source, base, status: 'unsaved' });
    updateWarning();
    return 'unsaved';
  }
}

export function discardHeldLabDraft(scope: string, topic: LabDraftTopic, language: SolutionLanguage): void {
  heldDrafts.delete(labDraftKey(scope, topic, language));
  updateWarning();
}

/** Remove a draft only after the caller has obtained an explicit confirmation. */
export function deleteLabDraft(scope: string, topic: LabDraftTopic, language: SolutionLanguage): boolean {
  try {
    window.localStorage.removeItem(labDraftKey(scope, topic, language));
    discardHeldLabDraft(scope, topic, language);
    return true;
  } catch { return false; }
}
