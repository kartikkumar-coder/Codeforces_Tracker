import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { PRACTICE_GUIDES } from '@/features/practice/model/guides';
import { trainingStorageKey } from '@/features/practice/model/trainingStore';

export interface ReflectionHandoff {
  topicId: string;
  problem: { contestId: number; index: string; name: string };
  note: string;
}

/** Keep the optional prompts in the existing journal note format. */
export function reflectionNote(note: string, invariant: string, edgeCase: string): string {
  if (!invariant.trim() && !edgeCase.trim()) return note;
  return [note.trim() ? `Reflection\n${note.trim()}` : '',
    invariant.trim() ? `Key invariant\n${invariant.trim()}` : '',
    edgeCase.trim() ? `Edge case\n${edgeCase.trim()}` : ''].filter(Boolean).join('\n\n');
}

export function guidanceSteps(topicId: string): string[] {
  const topic = PRACTICE_TOPICS.find(item => item.id === topicId);
  if (!topic) return [];
  const guide = PRACTICE_GUIDES[topic.id];
  return [topic.recognition, ...topic.hints, topic.pitfall, ...(guide ? [guide.cost] : [])];
}

const key = (accountId: string | null, handle: string) => 'cf-tracker-solve-reflection-v1:' + trainingStorageKey(accountId, handle);
const validTarget = (target: { contestId: number; index: string }) => Number.isSafeInteger(target.contestId) && target.contestId > 0 && /^[A-Z][0-9]{0,2}$/.test(target.index);

// Original prompts for a small set of well known public problems. Other problems
// use the learner's chosen technique without claiming it is the right solution.
const PROBLEM_PROMPTS: Readonly<Record<string, readonly string[]>> = {
  '4/A': ['Can both pieces have positive even weight?', 'What happens when the total is 2?', 'For larger even totals, can you take 2 as one piece?'],
  '71/A': ['Which words need shortening according to their length?', 'For a long word, which characters must remain?', 'Count only the characters between the first and last.'],
  '1/A': ['How many tiles are needed along each side?', 'A partial tile still counts as one tile.', 'Multiply the two rounded up counts using a wide integer.'],
  '279/B': ['What changes when you extend a consecutive group of books?', 'Because times are positive, can moving the left end reduce the total?', 'Maintain a window and shrink it while its sum exceeds the limit.'],
  '474/B': ['Which pile contains a given position in the combined sequence?', 'Build cumulative pile sizes and find the first total at least as large as the query.', 'A binary search on the cumulative totals answers each query.'],
  '580/A': ['When does a nondecreasing run stop?', 'Track the current run length and the best length so far.', 'Reset the current length to 1 when the next value is smaller.'],
};

export function problemGuidance(target: { contestId: number; index: string }): readonly string[] {
  return validTarget(target) ? PROBLEM_PROMPTS[`${target.contestId}/${target.index}`] ?? [] : [];
}

/** Keep journal handoffs in this tab and scoped to the active account and profile. */
export function readReflectionHandoff(accountId: string | null, handle: string): ReflectionHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(key(accountId, handle));
    if (!raw) return null;
    const value = JSON.parse(raw) as ReflectionHandoff;
    if (!value || !PRACTICE_TOPICS.some(topic => topic.id === value.topicId) || !value.problem
      || !validTarget(value.problem) || typeof value.problem.name !== 'string' || !value.problem.name.trim()
      || value.problem.name.length > 200 || typeof value.note !== 'string' || !value.note.trim() || value.note.length > 2000) return null;
    return value;
  } catch { return null; }
}

export function saveReflectionHandoff(accountId: string | null, handle: string, value: ReflectionHandoff): boolean {
  if (!validTarget(value.problem) || !PRACTICE_TOPICS.some(topic => topic.id === value.topicId)
    || !value.problem.name.trim() || value.problem.name.length > 200 || !value.note.trim() || value.note.length > 2000) return false;
  try {
    // Never overwrite an unread or pending reflection from another problem.
    const storageKey = key(accountId, handle);
    if (window.sessionStorage.getItem(storageKey) !== null) return false;
    window.sessionStorage.setItem(storageKey, JSON.stringify(value));
    return true;
  } catch { return false; }
}

export function clearReflectionHandoff(accountId: string | null, handle: string): void {
  try { window.sessionStorage.removeItem(key(accountId, handle)); } catch { /* Storage can be blocked. */ }
}
