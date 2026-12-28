import type { TraceCell, TraceStep, WalkthroughDraft, WalkthroughTrace } from '@/features/practice/study/walkthroughs';

export const MORE_TOPICS = ['implementation', 'brute-force', 'data-structures', 'backtracking', 'trees', 'bitmasks', 'combinatorics', 'divide-conquer'] as const;
export type MoreTopic = typeof MORE_TOPICS[number];
export type MoreInput =
  | { kind: 'implementation'; values: readonly number[]; target: number }
  | { kind: 'brute-force'; values: readonly number[]; target: number }
  | { kind: 'data-structures'; operations: readonly (number | null)[] }
  | { kind: 'backtracking'; values: readonly number[]; target: number }
  | { kind: 'trees'; vertices: number; edges: readonly (readonly [number, number])[]; start: number }
  | { kind: 'bitmasks'; n: number }
  | { kind: 'combinatorics'; n: number; k: number }
  | { kind: 'divide-conquer'; values: readonly number[] };

export const MORE_PRESETS: Record<MoreTopic, readonly { name: string; input: MoreInput }[]> = {
  implementation: [
    { name: 'Count repeated values', input: { kind: 'implementation', values: [2, 1, 2, 3, 2], target: 2 } },
    { name: 'Missing value', input: { kind: 'implementation', values: [1, 3, 4], target: 2 } },
  ],
  'brute-force': [
    { name: 'Multiple pairs', input: { kind: 'brute-force', values: [3, 1, 4, 2, 3], target: 5 } },
    { name: 'No pair', input: { kind: 'brute-force', values: [1, 2, 3], target: 9 } },
  ],
  'data-structures': [
    { name: 'Compare stack and queue', input: { kind: 'data-structures', operations: [1, 2, null, 3, null] } },
    { name: 'Remove from empty', input: { kind: 'data-structures', operations: [null, 4, null, null] } },
  ],
  backtracking: [
    { name: 'Find subsets', input: { kind: 'backtracking', values: [1, 2, 3], target: 3 } },
    { name: 'No solution', input: { kind: 'backtracking', values: [2, 4, 6], target: 3 } },
  ],
  trees: [
    { name: 'Branching tree', input: { kind: 'trees', vertices: 5, edges: [[1, 2], [1, 3], [2, 4], [2, 5]], start: 1 } },
    { name: 'Root at the end', input: { kind: 'trees', vertices: 3, edges: [[1, 2], [2, 3]], start: 3 } },
  ],
  bitmasks: [
    { name: 'Three elements', input: { kind: 'bitmasks', n: 3 } },
    { name: 'Empty set', input: { kind: 'bitmasks', n: 0 } },
  ],
  combinatorics: [
    { name: 'Choose two of five', input: { kind: 'combinatorics', n: 5, k: 2 } },
    { name: 'Choose none', input: { kind: 'combinatorics', n: 4, k: 0 } },
  ],
  'divide-conquer': [
    { name: 'Merge sorted halves', input: { kind: 'divide-conquer', values: [4, 1, 3, 2] } },
    { name: 'Odd length', input: { kind: 'divide-conquer', values: [5, -1, 5, 0, 2] } },
  ],
};

export const isMoreTopic = (topic: string): topic is MoreTopic => (MORE_TOPICS as readonly string[]).includes(topic);
export const isMoreInput = (input: { kind: string }): input is MoreInput => isMoreTopic(input.kind);
const bounded = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
const integer = (text: string) => /^-?\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;
const list = (text: string) => text.trim() ? text.split(',').map(integer) : [];

export function validateMore(input: MoreInput): string | null {
  switch (input.kind) {
    case 'implementation':
      return input.values.length >= 1 && input.values.length <= 8 && input.values.every(v => bounded(v, 0, 9)) && bounded(input.target, 0, 9)
        ? null : 'Use 1–8 digits and a target from 0 to 9.';
    case 'brute-force':
      return input.values.length >= 2 && input.values.length <= 7 && input.values.every(v => bounded(v, -9, 9)) && bounded(input.target, -18, 18)
        ? null : 'Use 2–7 integers from −9 to 9 and a target from −18 to 18.';
    case 'data-structures':
      return input.operations.length >= 1 && input.operations.length <= 8 && input.operations.every(v => v === null || bounded(v, -9, 9))
        ? null : 'Use 1–8 values from −9 to 9 or pop operations.';
    case 'backtracking':
      return input.values.length >= 1 && input.values.length <= 6 && input.values.every(v => bounded(v, 1, 9)) && bounded(input.target, 0, 30)
        ? null : 'Use 1–6 positive integers from 1 to 9 and a target from 0 to 30.';
    case 'trees': {
      if (!bounded(input.vertices, 1, 8) || !bounded(input.start, 1, input.vertices) || input.edges.length !== input.vertices - 1) {
        return 'Use 1–8 vertices, a root and exactly one fewer edges than vertices.';
      }
      const seen = new Set([input.start]);
      for (const [a, b] of input.edges) if (!bounded(a, 1, input.vertices) || !bounded(b, 1, input.vertices) || a === b) {
        return 'Every edge must join two different listed vertices.';
      }
      for (let i = 0; i < input.vertices; i++) for (const [a, b] of input.edges) {
        if (seen.has(a)) seen.add(b);
        if (seen.has(b)) seen.add(a);
      }
      return seen.size === input.vertices ? null : 'The edges must form a connected tree.';
    }
    case 'bitmasks': return bounded(input.n, 0, 5) ? null : 'Use a set size from 0 to 5.';
    case 'combinatorics': return bounded(input.n, 0, 8) && bounded(input.k, 0, input.n) ? null : 'Use 0 ≤ k ≤ n ≤ 8.';
    case 'divide-conquer':
      return input.values.length >= 1 && input.values.length <= 8 && input.values.every(v => bounded(v, -99, 99))
        ? null : 'Use 1–8 integers from −99 to 99.';
  }
}

export function moreDraft(input: MoreInput): Partial<WalkthroughDraft> {
  switch (input.kind) {
    case 'implementation': case 'brute-force': case 'backtracking':
      return { values: input.values.join(', '), target: String(input.target) };
    case 'divide-conquer': return { values: input.values.join(', ') };
    case 'data-structures': return { values: input.operations.map(v => v === null ? 'pop' : String(v)).join(', ') };
    case 'trees': return { vertices: String(input.vertices), start: String(input.start), edges: input.edges.map(([a, b]) => `${a}-${b}`).join(', ') };
    case 'bitmasks': return { target: String(input.n) };
    case 'combinatorics': return { left: String(input.n), right: String(input.k) };
  }
}

export function parseMore(topic: MoreTopic, draft: WalkthroughDraft): { input: MoreInput | null; error: string | null } {
  if (Object.values(draft).some(value => value.length > 200)) return { input: null, error: 'Keep each input under 200 characters.' };
  let input: MoreInput;
  switch (topic) {
    case 'implementation': case 'brute-force': case 'backtracking':
      input = { kind: topic, values: list(draft.values), target: integer(draft.target) }; break;
    case 'divide-conquer': input = { kind: topic, values: list(draft.values) }; break;
    case 'data-structures':
      input = { kind: topic, operations: draft.values.trim() ? draft.values.split(',').map(v => v.trim() === 'pop' ? null : integer(v)) : [] }; break;
    case 'trees': {
      const edges: [number, number][] = [];
      for (const piece of draft.edges.trim() ? draft.edges.split(',') : []) {
        const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(piece);
        if (!match) return { input: null, error: 'Write edges as 1-2, 2-3.' };
        edges.push([Number(match[1]), Number(match[2])]);
      }
      input = { kind: topic, vertices: integer(draft.vertices), start: integer(draft.start), edges }; break;
    }
    case 'bitmasks': input = { kind: topic, n: integer(draft.target) }; break;
    case 'combinatorics': input = { kind: topic, n: integer(draft.left), k: integer(draft.right) }; break;
  }
  const error = validateMore(input);
  return { input: error ? null : input, error };
}

export function describeMore(input: MoreInput): string {
  switch (input.kind) {
    case 'implementation': case 'brute-force': case 'backtracking': return `[${input.values.join(', ')}], target ${input.target}.`;
    case 'divide-conquer': return `[${input.values.join(', ')}].`;
    case 'data-structures': return `Operations ${input.operations.map(v => v === null ? 'pop' : String(v)).join(', ')}.`;
    case 'trees': return `Vertices 1–${input.vertices}, root ${input.start}, edges ${input.edges.map(([a, b]) => `${a}-${b}`).join(', ') || 'none'}.`;
    case 'bitmasks': return `Set size ${input.n}.`;
    case 'combinatorics': return `Choose ${input.k} from ${input.n}.`;
  }
}

const cell = (label: string, value: string | number, tone: TraceCell['tone'] = 'muted'): TraceCell => ({ label, value: String(value), tone });
const fact = (label: string, value: string | number) => ({ label, value: String(value) });
const arrayCells = (values: readonly number[], current = -1) => values.map((v, i) => cell(`Index ${i}`, v, i === current ? 'current' : 'muted'));

function countTrace(values: readonly number[], target: number): WalkthroughTrace<number> {
  let count = 0;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = -1) => steps.push({ title, explanation,
    facts: [fact('Target', target), fact('Count', count)],
    rows: [{ label: 'Input', cells: arrayCells(values, current) }] });
  snapshot('Initialize the counter', 'Start the count at zero.');
  values.forEach((value, index) => {
    if (value === target) { count++; snapshot('Count a match', `${value} equals the target. Increase the counter.`, index); }
    else snapshot('Skip a different value', `${value} differs from the target. Keep the counter unchanged.`, index);
  });
  snapshot('Counting complete', `The target occurs ${count} times.`);
  return { invariant: 'After each value, the counter equals the number of target matches in the processed prefix.', steps, answer: count };
}

function pairTrace(values: readonly number[], target: number): WalkthroughTrace<[number, number][]> {
  const pairs: [number, number][] = [], steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, a = -1, b = -1) => steps.push({ title, explanation,
    facts: [fact('Target', target), fact('Matches', pairs.length)],
    rows: [{ label: 'Input', cells: values.map((v, i) => cell(`Index ${i}`, v, i === a || i === b ? 'current' : 'muted')) }] });
  snapshot('Initialize pair search', 'Examine every pair of distinct indices once.');
  for (let a = 0; a < values.length; a++) for (let b = a + 1; b < values.length; b++) {
    const sum = values[a] + values[b];
    if (sum === target) { pairs.push([a, b]); snapshot('Record a matching pair', `${values[a]} + ${values[b]} = ${sum}.`, a, b); }
    else snapshot('Reject a pair', `${values[a]} + ${values[b]} = ${sum}, which differs from the target.`, a, b);
  }
  snapshot('Pair search complete', 'All index pairs have been examined.');
  return { invariant: 'The inner index is always greater than the outer index, so each distinct pair is examined exactly once.', steps, answer: pairs };
}

function containersTrace(operations: readonly (number | null)[]): WalkthroughTrace<{ stack: number[]; queue: number[] }> {
  const stack: number[] = [], queue: number[] = [], steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string) => steps.push({ title, explanation, facts: [],
    rows: [
      { label: 'Stack, bottom to top', cells: stack.map((v, i) => cell(`Position ${i}`, v, i === stack.length - 1 ? 'current' : 'muted')) },
      { label: 'Queue, front to back', cells: queue.map((v, i) => cell(`Position ${i}`, v, i === 0 ? 'current' : 'muted')) },
    ] });
  snapshot('Initialize containers', 'Both containers start empty.');
  for (const value of operations) {
    if (value === null) {
      if (!stack.length) snapshot('Skip an empty removal', 'Neither container has a value to remove.');
      else {
        const last = stack.pop()!, first = queue.shift()!;
        snapshot('Remove values', `The stack removes ${last}, the most recent value. The queue removes ${first}, the oldest.`);
      }
    } else {
      stack.push(value); queue.push(value);
      snapshot('Insert a value', `Add ${value} to the top of the stack and the back of the queue.`);
    }
  }
  snapshot('Operations complete', 'Compare the remaining order in each container.');
  return { invariant: 'A stack removes the most recently inserted value. A queue removes the earliest remaining value.',
    steps, answer: { stack, queue } };
}

function subsetTrace(values: readonly number[], target: number): WalkthroughTrace<number[][]> {
  const steps: TraceStep[] = [], answers: number[][] = [], path: number[] = [];
  const snapshot = (title: string, explanation: string, index: number, sum: number) => steps.push({ title, explanation,
    facts: [fact('Running sum', sum), fact('Target', target), fact('Solutions', answers.length)],
    rows: [{ label: 'Selected indices', cells: path.map(i => cell(`Index ${i}`, values[i], 'done')) },
      { label: 'Input', cells: arrayCells(values, index) }] });
  const visit = (index: number, sum: number) => {
    if (sum === target) {
      answers.push([...path]); snapshot('Record a subset', 'The selected values reach the target.', index, sum); return;
    }
    if (sum > target || index === values.length) {
      snapshot('Prune this branch', 'Positive remaining values cannot bring this branch to the target.', index, sum); return;
    }
    path.push(index); snapshot('Include a value', `Try including the value at index ${index}.`, index, sum + values[index]);
    visit(index + 1, sum + values[index]);
    path.pop(); snapshot('Backtrack', `Remove index ${index} before exploring the other choice.`, index, sum);
    visit(index + 1, sum);
  };
  snapshot('Initialize the search', 'Start with an empty selection.', -1, 0);
  visit(0, 0);
  snapshot('Subset search complete', `Found ${answers.length} matching subsets.`, -1, 0);
  return { invariant: 'The path contains only indices chosen before the current position. Undo each choice before exploring its alternative.',
    steps, answer: answers };
}

function treeTrace(vertices: number, edges: readonly (readonly [number, number])[], start: number): WalkthroughTrace<number[]> {
  const neighbors = Array.from({ length: vertices + 1 }, () => [] as number[]);
  for (const [a, b] of edges) { neighbors[a].push(b); neighbors[b].push(a); }
  neighbors.forEach(list => list.sort((a, b) => a - b));
  const sizes = Array<number>(vertices + 1).fill(0), parents = Array<number | null>(vertices + 1).fill(null);
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = 0) => steps.push({ title, explanation,
    facts: [fact('Root', start), fact('Current vertex', current || '—')],
    rows: [{ label: 'Subtree sizes', cells: Array.from({ length: vertices }, (_, i) => {
      const v = i + 1;
      return cell(`Vertex ${v}`, sizes[v] ? `Size ${sizes[v]}, parent ${parents[v] ?? '—'}` : 'Pending',
        v === current ? 'current' : sizes[v] ? 'done' : 'muted');
    }) }] });
  const visit = (v: number, parent: number): number => {
    parents[v] = parent || null;
    snapshot('Enter a vertex', `Visit ${v} and explore neighbors other than its parent.`, v);
    let size = 1;
    for (const child of neighbors[v]) if (child !== parent) size += visit(child, v);
    sizes[v] = size;
    snapshot('Finish a subtree', `Vertex ${v} contributes one plus its child subtree sizes, for a total of ${size}.`, v);
    return size;
  };
  snapshot('Initialize the tree', 'Choose the root and compute sizes after visiting children.');
  visit(start, 0);
  snapshot('Tree traversal complete', 'Every vertex now has a subtree size.');
  return { invariant: 'In a tree, excluding the parent avoids revisiting a vertex. A subtree size is one plus the sizes of its children.',
    steps, answer: sizes.slice(1) };
}

function maskTrace(n: number): WalkthroughTrace<number[][]> {
  const subsets: number[][] = [], steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, mask: number) => steps.push({ title, explanation,
    facts: [fact('Mask', mask), fact('Subsets listed', subsets.length)],
    rows: [{ label: 'Bits by element index', cells: Array.from({ length: n }, (_, i) =>
      cell(`Element ${i}`, (mask >> i) & 1, (mask & (1 << i)) ? 'done' : 'muted')) }] });
  snapshot('Initialize masks', 'Start with the mask whose bits are all zero.', 0);
  for (let mask = 0; mask < 1 << n; mask++) {
    const chosen = Array.from({ length: n }, (_, i) => i).filter(i => (mask & (1 << i)) !== 0);
    subsets.push(chosen);
    snapshot('Read a subset from the mask', chosen.length ? `Set bits select elements ${chosen.join(', ')}.` : 'No bits are set, so the subset is empty.', mask);
  }
  snapshot('Enumeration complete', 'Every possible mask has been read.', (1 << n) - 1);
  return { invariant: 'Each of the n bits independently selects one element. The masks from zero through 2ⁿ − 1 enumerate every subset.',
    steps, answer: subsets };
}

function combinationTrace(n: number, k: number): WalkthroughTrace<number> {
  const rows: number[][] = [[1]], steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, row: number) => steps.push({ title, explanation,
    facts: [fact('Choose', k), fact('Row', row)],
    rows: [{ label: 'Pascal triangle row', cells: rows[row].map((v, i) => cell(`k = ${i}`, v, i === k ? 'current' : 'done')) }] });
  snapshot('Initialize Pascal triangle', 'There is one way to choose zero elements from an empty set.', 0);
  for (let row = 1; row <= n; row++) {
    const previous = rows[row - 1];
    rows.push(Array.from({ length: row + 1 }, (_, i) => (previous[i - 1] ?? 0) + (previous[i] ?? 0)));
    snapshot('Build the next row', 'Each entry adds the two entries above it, with zero outside the previous row.', row);
  }
  snapshot('Combination count found', `There are ${rows[n][k]} ways to choose ${k} of ${n} elements.`, n);
  return { invariant: 'C(n, k) = C(n − 1, k − 1) + C(n − 1, k). The two cases include or exclude the last element.',
    steps, answer: rows[n][k] };
}

function mergeSortTrace(values: readonly number[]): WalkthroughTrace<number[]> {
  const array = [...values], steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, left: number, right: number) => steps.push({ title, explanation,
    facts: [fact('Interval', `[${left}, ${right})`)],
    rows: [{ label: 'Array', cells: array.map((v, i) => cell(`Index ${i}`, v, i >= left && i < right ? 'current' : 'muted')) }] });
  const sort = (left: number, right: number) => {
    if (right - left <= 1) { snapshot('Reach a base case', 'A single value is already sorted.', left, right); return; }
    const mid = left + Math.floor((right - left) / 2);
    snapshot('Divide the interval', `Split at index ${mid}, then sort each half.`, left, right);
    sort(left, mid); sort(mid, right);
    const a = array.slice(left, mid), b = array.slice(mid, right);
    let i = 0, j = 0, out = left;
    while (i < a.length || j < b.length) {
      array[out] = j >= b.length || (i < a.length && a[i] <= b[j]) ? a[i++] : b[j++];
      snapshot('Merge the halves', `Using temporary copies of the halves, write the smaller remaining value at index ${out}.`, left, right);
      out++;
    }
  };
  sort(0, array.length);
  snapshot('Merge sort complete', 'The whole array is sorted.', 0, array.length);
  return { invariant: 'Before merging, both halves are sorted. Repeatedly taking the smaller next value produces a sorted interval.',
    steps, answer: array };
}

export function moreTrace(input: MoreInput): WalkthroughTrace {
  const error = validateMore(input);
  if (error) throw new RangeError(error);
  switch (input.kind) {
    case 'implementation': return countTrace(input.values, input.target);
    case 'brute-force': return pairTrace(input.values, input.target);
    case 'data-structures': return containersTrace(input.operations);
    case 'backtracking': return subsetTrace(input.values, input.target);
    case 'trees': return treeTrace(input.vertices, input.edges, input.start);
    case 'bitmasks': return maskTrace(input.n);
    case 'combinatorics': return combinationTrace(input.n, input.k);
    case 'divide-conquer': return mergeSortTrace(input.values);
  }
}
