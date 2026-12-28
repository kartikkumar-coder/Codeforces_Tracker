import type { TraceCell, TraceStep, WalkthroughDraft, WalkthroughTrace } from '@/features/practice/study/walkthroughs';
import {
  MORE_PRESETS, MORE_TOPICS, describeMore, isMoreInput, isMoreTopic, moreDraft, moreTrace, parseMore, validateMore, type MoreInput,
} from '@/features/practice/study/moreWalkthroughs';

export const EXTRA_TOPICS = ['sorting', 'strings', 'number-theory', 'greedy', ...MORE_TOPICS] as const;
export type ExtraTopic = typeof EXTRA_TOPICS[number];
export type ExtraInput = MoreInput
  | { kind: 'sorting'; values: readonly number[] }
  | { kind: 'strings'; text: string; pattern: string }
  | { kind: 'number-theory'; a: number; b: number }
  | { kind: 'greedy'; intervals: readonly (readonly [number, number])[] };

export const EXTRA_PRESETS: Record<ExtraTopic, readonly { name: string; input: ExtraInput }[]> = {
  ...MORE_PRESETS,
  sorting: [
    { name: 'Repeated values', input: { kind: 'sorting', values: [4, 2, 4, 1, 3] } },
    { name: 'Already sorted', input: { kind: 'sorting', values: [1, 2, 3] } },
    { name: 'One value', input: { kind: 'sorting', values: [7] } },
  ],
  strings: [
    { name: 'Overlapping matches', input: { kind: 'strings', text: 'ababa', pattern: 'aba' } },
    { name: 'No match', input: { kind: 'strings', text: 'abcabc', pattern: 'abd' } },
    { name: 'Repeated character', input: { kind: 'strings', text: 'aaaa', pattern: 'aa' } },
  ],
  'number-theory': [
    { name: 'Euclidean algorithm', input: { kind: 'number-theory', a: 48, b: 18 } },
    { name: 'One zero', input: { kind: 'number-theory', a: 0, b: 21 } },
    { name: 'Coprime values', input: { kind: 'number-theory', a: 35, b: 12 } },
  ],
  greedy: [
    { name: 'Choose compatible meetings', input: { kind: 'greedy', intervals: [[0, 3], [1, 2], [2, 4], [4, 6]] } },
    { name: 'Nested intervals', input: { kind: 'greedy', intervals: [[0, 8], [1, 3], [3, 5], [5, 7]] } },
    { name: 'No meetings', input: { kind: 'greedy', intervals: [] } },
  ],
};

export function isExtraTopic(topic: string): topic is ExtraTopic {
  return (EXTRA_TOPICS as readonly string[]).includes(topic);
}

export function isExtraInput(input: { kind: string }): input is ExtraInput {
  return isExtraTopic(input.kind);
}

const integer = (text: string) => /^-?\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;
const bounded = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;

export function validateExtra(input: ExtraInput): string | null {
  if (isMoreInput(input)) return validateMore(input);
  switch (input.kind) {
    case 'sorting':
      return input.values.length >= 1 && input.values.length <= 8 && input.values.every(v => bounded(v, -99, 99))
        ? null : 'Use 1–8 integers from −99 to 99.';
    case 'strings':
      return /^[a-z]{1,12}$/.test(input.text) && /^[a-z]{1,6}$/.test(input.pattern)
        ? null : 'Use lowercase letters a–z, with 1–12 text characters and 1–6 pattern characters.';
    case 'number-theory':
      return bounded(input.a, 0, 99) && bounded(input.b, 0, 99) && (input.a !== 0 || input.b !== 0)
        ? null : 'Use two integers from 0 to 99, with at least one nonzero.';
    case 'greedy':
      return input.intervals.length <= 8 && input.intervals.every(([a, b]) => bounded(a, 0, 20) && bounded(b, a + 1, 20))
        ? null : 'Use up to 8 intervals with 0 ≤ start < end ≤ 20.';
  }
}

export function extraDraft(input: ExtraInput): Partial<WalkthroughDraft> {
  if (isMoreInput(input)) return moreDraft(input);
  switch (input.kind) {
    case 'sorting': return { values: input.values.join(', ') };
    case 'strings': return { values: input.text, target: input.pattern };
    case 'number-theory': return { left: String(input.a), right: String(input.b) };
    case 'greedy': return { edges: input.intervals.map(([a, b]) => `${a}-${b}`).join(', ') };
  }
}

export function parseExtra(topic: ExtraTopic, draft: WalkthroughDraft): { input: ExtraInput | null; error: string | null } {
  if (isMoreTopic(topic)) return parseMore(topic, draft);
  if (Object.values(draft).some(value => value.length > 200)) return { input: null, error: 'Keep each input under 200 characters.' };
  let input: ExtraInput;
  switch (topic) {
    case 'sorting': input = { kind: topic, values: draft.values.trim() ? draft.values.split(',').map(integer) : [] }; break;
    case 'strings': input = { kind: topic, text: draft.values.trim(), pattern: draft.target.trim() }; break;
    case 'number-theory': input = { kind: topic, a: integer(draft.left), b: integer(draft.right) }; break;
    case 'greedy': {
      const intervals: [number, number][] = [];
      for (const piece of draft.edges.trim() ? draft.edges.split(',') : []) {
        const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(piece);
        if (!match) return { input: null, error: 'Write intervals as 0-3, 3-5.' };
        intervals.push([Number(match[1]), Number(match[2])]);
      }
      input = { kind: topic, intervals };
      break;
    }
  }
  const error = validateExtra(input);
  return { input: error ? null : input, error };
}

export function describeExtra(input: ExtraInput): string {
  if (isMoreInput(input)) return describeMore(input);
  switch (input.kind) {
    case 'sorting': return `[${input.values.join(', ')}].`;
    case 'strings': return `Text “${input.text}”, pattern “${input.pattern}”.`;
    case 'number-theory': return `Find the greatest common divisor of ${input.a} and ${input.b}.`;
    case 'greedy': return `Intervals ${input.intervals.map(([a, b]) => `[${a}, ${b})`).join(', ') || 'none'}.`;
  }
}

const cell = (label: string, value: string | number, tone: TraceCell['tone'] = 'muted'): TraceCell => ({ label, value: String(value), tone });
const fact = (label: string, value: string | number) => ({ label, value: String(value) });

function insertionSort(values: readonly number[]): WalkthroughTrace<number[]> {
  const array: (number | null)[] = [...values], steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, sorted: number, current = -1, key: number | null = null) => steps.push({
    title, explanation, facts: [fact('Sorted prefix', sorted), fact('Held value', key ?? '—')],
    rows: [{ label: 'Array', cells: array.map((v, i) => cell(`Index ${i}`, v ?? 'Hole',
      i === current ? 'current' : i < sorted ? 'done' : 'muted')) }],
  });
  snapshot('Initialize the sorted prefix', 'The first value is already sorted.', 1);
  for (let i = 1; i < array.length; i++) {
    const key = array[i]!;
    array[i] = null;
    let hole = i;
    snapshot('Hold the next value', `Remove ${key} temporarily to make room for it in the sorted prefix.`, i, hole, key);
    while (hole > 0 && array[hole - 1]! > key) {
      array[hole] = array[hole - 1]; array[hole - 1] = null; hole--;
      snapshot('Shift a larger value', `Move the larger value right to make room for ${key}.`, i, hole, key);
    }
    array[hole] = key;
    snapshot('Insert the held value', `Place ${key} at index ${hole}. The prefix is sorted again.`, i + 1, hole);
  }
  snapshot('Sorting complete', 'The entire array is sorted in ascending order.', array.length);
  return { invariant: 'Before each insertion, the prefix is sorted. Shifting larger values right makes a place for the held value.', steps, answer: array as number[] };
}

function kmp(text: string, pattern: string): WalkthroughTrace<number[]> {
  const prefix = Array<number>(pattern.length).fill(0), steps: TraceStep[] = [], matches: number[] = [];
  let built = 1, matched = 0, current = -1, searching = false;
  const snapshot = (title: string, explanation: string) => steps.push({
    title, explanation, facts: [fact('Matched prefix length', matched), fact('Matches found', matches.length)],
    rows: [
      { label: 'Pattern', cells: [...pattern].map((c, i) => cell(`Index ${i}`, c, !searching && i === current ? 'current' : i < matched ? 'done' : 'muted')) },
      { label: 'Prefix table', cells: prefix.map((v, i) => cell(`Index ${i}`, i < built ? v : 'Pending', i < built ? 'done' : 'muted')) },
      { label: 'Text', cells: [...text].map((c, i) => cell(`Index ${i}`, c, searching && i === current ? 'current' : 'muted')) },
    ],
  });
  snapshot('Initialize the prefix table', 'The first pattern character has a prefix length of zero.');
  let j = 0;
  for (let i = 1; i < pattern.length; i++) {
    current = i;
    while (j > 0 && pattern[i] !== pattern[j]) { j = prefix[j - 1]; matched = j; snapshot('Fall back in the pattern', 'Use the previous prefix length to avoid repeating comparisons.'); }
    if (pattern[i] === pattern[j]) j++;
    prefix[i] = j; built = i + 1; matched = j; current = i;
    snapshot('Record a prefix length', `The longest proper prefix ending at pattern index ${i} has length ${j}.`);
  }
  j = 0; matched = 0; current = -1; searching = true;
  snapshot('Start searching the text', 'The prefix table is ready. Compare text characters with the pattern.');
  for (let i = 0; i < text.length; i++) {
    current = i;
    while (j > 0 && text[i] !== pattern[j]) {
      j = prefix[j - 1]; matched = j;
      snapshot('Fall back in the pattern', `Keep the ${j} characters that can still match.`);
    }
    if (text[i] === pattern[j]) j++;
    matched = j;
    snapshot('Compare a text character', `After text index ${i}, ${j} pattern characters match.`);
    if (j === pattern.length) {
      matches.push(i - pattern.length + 1);
      snapshot('Record a match', `The pattern starts at index ${matches.at(-1)}.`);
      j = prefix[j - 1]; matched = j;
    }
  }
  snapshot('Search complete', matches.length ? `Matches start at indices ${matches.join(', ')}.` : 'The pattern does not occur in the text.');
  return { invariant: 'The matched length describes a prefix of the pattern that is also a suffix of the text already read. The prefix table gives the next possible length after a mismatch.', steps, answer: matches };
}

function gcd(a: number, b: number): WalkthroughTrace<number> {
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string) => steps.push({ title, explanation,
    facts: [fact('a', a), fact('b', b)], rows: [] });
  snapshot('Initialize the pair', 'Start with the two nonnegative integers.');
  while (b !== 0) {
    const remainder = a % b, old = a;
    a = b; b = remainder;
    snapshot('Replace with the remainder', `${old} mod ${a} = ${b}. The common divisors stay the same.`);
  }
  snapshot('Greatest common divisor found', `The second value is zero, so the greatest common divisor is ${a}.`);
  return { invariant: 'Replacing a and b with b and a mod b preserves their common divisors.', steps, answer: a };
}

function intervalSchedule(intervals: readonly (readonly [number, number])[]): WalkthroughTrace<number[]> {
  const order = intervals.map(([start, end], index) => ({ start, end, index }))
    .sort((a, b) => a.end - b.end || a.start - b.start || a.index - b.index);
  const chosen: number[] = [], steps: TraceStep[] = [];
  let end = 0;
  const snapshot = (title: string, explanation: string, current = -1) => steps.push({ title, explanation,
    facts: [fact('Last finish', end), fact('Selected', chosen.length)],
    rows: [{ label: 'Intervals by finish time', cells: order.map(item => cell(`Interval ${item.index}`,
      `[${item.start}, ${item.end})`, item.index === current ? 'current' : chosen.includes(item.index) ? 'done' : 'muted')) }],
  });
  snapshot('Sort by finish time', 'Consider intervals in ascending finish time order.');
  for (const item of order) {
    if (item.start >= end) {
      chosen.push(item.index); end = item.end;
      snapshot('Select a compatible interval', `Interval ${item.index} starts after or when the previous selection ends.`, item.index);
    } else snapshot('Skip an overlapping interval', `Interval ${item.index} starts before ${end}.`, item.index);
  }
  snapshot('Schedule complete', 'The selected intervals do not overlap.');
  return { invariant: 'Choosing the earliest finishing compatible interval leaves the most time for later intervals.', steps, answer: chosen };
}

export function extraTrace(input: ExtraInput): WalkthroughTrace {
  if (isMoreInput(input)) return moreTrace(input);
  const error = validateExtra(input);
  if (error) throw new RangeError(error);
  switch (input.kind) {
    case 'sorting': return insertionSort(input.values);
    case 'strings': return kmp(input.text, input.pattern);
    case 'number-theory': return gcd(input.a, input.b);
    case 'greedy': return intervalSchedule(input.intervals);
  }
}
