import { EXTRA_PRESETS, EXTRA_TOPICS, extraDraft, extraTrace, isExtraInput, isExtraTopic, parseExtra, validateExtra, type ExtraInput } from '@/features/practice/study/extraWalkthroughs';

export const WALKTHROUGH_TOPICS = ['binary-search', 'prefix-sums', 'two-pointers', 'graphs', 'shortest-paths', 'dp', 'dsu', 'segment-tree', ...EXTRA_TOPICS] as const;
export type WalkthroughTopic = typeof WALKTHROUGH_TOPICS[number];

type ArraySearch = { kind: 'binary-search'; values: readonly number[]; target: number };
type PrefixQuery = { kind: 'prefix-sums'; values: readonly number[]; left: number; right: number };
type PairSearch = { kind: 'two-pointers'; values: readonly number[]; target: number };
type BreadthFirst = { kind: 'graphs'; vertices: number; edges: readonly (readonly [number, number])[]; start: number };
type Dijkstra = { kind: 'shortest-paths'; vertices: number; edges: readonly (readonly [number, number, number])[]; start: number };
type CoinChange = { kind: 'dp'; values: readonly number[]; target: number };
type DisjointSets = { kind: 'dsu'; vertices: number; edges: readonly (readonly [number, number])[] };
type SegmentTree = { kind: 'segment-tree'; values: readonly number[]; left: number; right: number; updateIndex: number; updateValue: number };
export type WalkthroughInput = ArraySearch | PrefixQuery | PairSearch | BreadthFirst | Dijkstra | CoinChange | DisjointSets | SegmentTree | ExtraInput;
export { describeExtra, isExtraInput } from '@/features/practice/study/extraWalkthroughs';

export type CellTone = 'current' | 'kept' | 'done' | 'muted';
export interface TraceCell { label: string; value: string; tone: CellTone }
export interface TraceRow { label: string; cells: TraceCell[] }
export interface TraceStep {
  title: string;
  explanation: string;
  facts: { label: string; value: string }[];
  rows: TraceRow[];
}
export interface WalkthroughTrace<T = unknown> {
  invariant: string;
  steps: TraceStep[];
  answer: T;
}

/** Build a short, deterministic prediction question for the next distinct step. */
export function nextStepQuestion(trace: WalkthroughTrace, step: number): { options: string[]; answer: string; explanation: string } | null {
  const next = trace.steps[step + 1];
  if (!next || next.title === trace.steps[step]?.title) return null;
  const alternatives = [...new Set(trace.steps.map(item => item.title))].filter(title => title !== next.title);
  if (!alternatives.length) return null;
  const options = [next.title, ...alternatives.slice(0, 2)];
  const position = (step + 1) % options.length;
  return { options: [...options.slice(position), ...options.slice(0, position)], answer: next.title, explanation: next.explanation };
}

export interface WalkthroughPreset { name: string; input: WalkthroughInput }
export const WALKTHROUGH_PRESETS: Record<WalkthroughTopic, readonly WalkthroughPreset[]> = {
  ...EXTRA_PRESETS,
  'binary-search': [
    { name: 'Repeated values', input: { kind: 'binary-search', values: [1, 3, 3, 7, 9], target: 3 } },
    { name: 'Insert after the end', input: { kind: 'binary-search', values: [2, 4, 8], target: 10 } },
    { name: 'Empty array', input: { kind: 'binary-search', values: [], target: 0 } },
  ],
  'prefix-sums': [
    { name: 'A middle range', input: { kind: 'prefix-sums', values: [3, 1, 4, 2], left: 1, right: 3 } },
    { name: 'Negative values', input: { kind: 'prefix-sums', values: [5, -2, 4, -3], left: 1, right: 4 } },
    { name: 'Empty range', input: { kind: 'prefix-sums', values: [2, 6], left: 1, right: 1 } },
  ],
  'two-pointers': [
    { name: 'Find a pair', input: { kind: 'two-pointers', values: [1, 3, 4, 6, 9], target: 7 } },
    { name: 'No matching pair', input: { kind: 'two-pointers', values: [1, 2, 4, 8], target: 13 } },
    { name: 'Equal values at distinct indices', input: { kind: 'two-pointers', values: [2, 2, 2, 5], target: 4 } },
  ],
  graphs: [
    { name: 'A graph with a cycle', input: { kind: 'graphs', vertices: 5, edges: [[1, 2], [1, 3], [2, 4], [3, 4], [4, 5]], start: 1 } },
    { name: 'Disconnected vertices', input: { kind: 'graphs', vertices: 5, edges: [[1, 2], [2, 3], [4, 5]], start: 2 } },
    { name: 'One vertex', input: { kind: 'graphs', vertices: 1, edges: [], start: 1 } },
  ],
  'shortest-paths': [
    { name: 'A cheaper indirect route', input: { kind: 'shortest-paths', vertices: 4, start: 1, edges: [[1, 2, 7], [1, 3, 2], [3, 2, 1], [2, 4, 3], [3, 4, 9]] } },
    { name: 'Zero weight and an isolated vertex', input: { kind: 'shortest-paths', vertices: 4, start: 1, edges: [[1, 2, 0], [2, 3, 4]] } },
    { name: 'One vertex', input: { kind: 'shortest-paths', vertices: 1, start: 1, edges: [] } },
  ],
  dp: [
    { name: 'Greedy choice fails', input: { kind: 'dp', values: [1, 3, 4], target: 6 } },
    { name: 'Unreachable amount', input: { kind: 'dp', values: [4, 6], target: 5 } },
    { name: 'Zero amount', input: { kind: 'dp', values: [2, 5], target: 0 } },
  ],
  dsu: [
    { name: 'Merge two groups', input: { kind: 'dsu', vertices: 5, edges: [[1, 2], [3, 4], [2, 4], [4, 1]] } },
    { name: 'Repeated union', input: { kind: 'dsu', vertices: 3, edges: [[1, 2], [2, 1], [3, 3]] } },
    { name: 'Separate vertices', input: { kind: 'dsu', vertices: 4, edges: [] } },
  ],
  'segment-tree': [
    { name: 'Update inside the range', input: { kind: 'segment-tree', values: [2, 1, 4, 3], left: 1, right: 4, updateIndex: 2, updateValue: 7 } },
    { name: 'Update outside the range', input: { kind: 'segment-tree', values: [5, -2, 3], left: 0, right: 2, updateIndex: 2, updateValue: -4 } },
    { name: 'Empty range', input: { kind: 'segment-tree', values: [8], left: 0, right: 0, updateIndex: 0, updateValue: 1 } },
  ],
};

export interface WalkthroughDraft {
  values: string; target: string; left: string; right: string;
  vertices: string; edges: string; start: string;
  updateIndex: string; updateValue: string;
}

export function draftFromInput(input: WalkthroughInput): WalkthroughDraft {
  const draft = { values: '', target: '', left: '', right: '', vertices: '', edges: '', start: '', updateIndex: '', updateValue: '' };
  if (isExtraInput(input)) return { ...draft, ...extraDraft(input) };
  switch (input.kind) {
    case 'binary-search': case 'two-pointers': case 'dp':
      return { ...draft, values: input.values.join(', '), target: String(input.target) };
    case 'prefix-sums':
      return { ...draft, values: input.values.join(', '), left: String(input.left), right: String(input.right) };
    case 'segment-tree':
      return { ...draft, values: input.values.join(', '), left: String(input.left), right: String(input.right),
        updateIndex: String(input.updateIndex), updateValue: String(input.updateValue) };
    case 'dsu':
      return { ...draft, vertices: String(input.vertices), edges: input.edges.map(([a, b]) => `${a}-${b}`).join(', ') };
    case 'graphs':
      return { ...draft, vertices: String(input.vertices), edges: input.edges.map(([a, b]) => `${a}-${b}`).join(', '), start: String(input.start) };
    case 'shortest-paths':
      return { ...draft, vertices: String(input.vertices), edges: input.edges.map(([a, b, w]) => `${a}-${b}:${w}`).join(', '), start: String(input.start) };
  }
}

function integer(text: string): number {
  const value = text.trim();
  return /^-?\d+$/.test(value) ? Number(value) : NaN;
}

function bounded(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

/** Validate both custom inputs and programmatic callers before building a trace. */
export function validateWalkthroughInput(input: WalkthroughInput): string | null {
  if (isExtraInput(input)) return validateExtra(input);
  if (input.kind === 'dsu') {
    if (!bounded(input.vertices, 1, 8) || input.edges.length > 12
      || input.edges.some(([a, b]) => !bounded(a, 1, input.vertices) || !bounded(b, 1, input.vertices))) {
      return 'Use 1–8 vertices and up to 12 union operations between listed vertices.';
    }
    return null;
  }
  if (input.kind === 'segment-tree') {
    if (input.values.length < 1 || input.values.length > 8 || input.values.some(v => !bounded(v, -99, 99))
      || !bounded(input.left, 0, input.values.length) || !bounded(input.right, input.left, input.values.length)
      || !bounded(input.updateIndex, 0, input.values.length - 1) || !bounded(input.updateValue, -99, 99)) {
      return 'Use 1–8 values from −99 to 99, a valid half-open range, and a valid point update.';
    }
    return null;
  }
  if (input.kind === 'shortest-paths') {
    if (!bounded(input.vertices, 1, 7) || !bounded(input.start, 1, input.vertices)) return 'Use 1–7 vertices and a start vertex in that range.';
    if (input.edges.length > 12) return 'Use at most 12 weighted edges.';
    const seen = new Set<string>();
    for (const [a, b, weight] of input.edges) {
      if (!bounded(a, 1, input.vertices) || !bounded(b, 1, input.vertices) || a === b || !bounded(weight, 0, 20)) {
        return 'Each edge must join different vertices and have an integer weight from 0 to 20.';
      }
      const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
      if (seen.has(key)) return 'List each undirected edge only once.';
      seen.add(key);
    }
    return null;
  }
  if (input.kind === 'dp') {
    if (!bounded(input.target, 0, 20) || input.values.length < 1 || input.values.length > 6
      || input.values.some(value => !bounded(value, 1, 10)) || new Set(input.values).size !== input.values.length) {
      return 'Use 1–6 distinct coin values from 1 to 10 and an amount from 0 to 20.';
    }
    return null;
  }
  if (input.kind === 'graphs') {
    if (!bounded(input.vertices, 1, 8) || !bounded(input.start, 1, input.vertices)) return 'Use 1–8 vertices and a start vertex in that range.';
    if (input.edges.length > 16) return 'Use at most 16 edges.';
    const seen = new Set<string>();
    for (const [a, b] of input.edges) {
      if (!bounded(a, 1, input.vertices) || !bounded(b, 1, input.vertices) || a === b) return 'Each edge must join two different listed vertices.';
      const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
      if (seen.has(key)) return 'List each undirected edge only once.';
      seen.add(key);
    }
    return null;
  }
  if (input.values.length > 10 || input.values.some(value => !bounded(value, -99, 99))) return 'Use up to 10 integers between −99 and 99.';
  if (input.kind === 'binary-search' || input.kind === 'two-pointers') {
    if (!bounded(input.target, input.kind === 'two-pointers' ? -198 : -99, input.kind === 'two-pointers' ? 198 : 99)) return 'The target is outside the allowed integer range.';
    if (input.kind === 'two-pointers' && input.values.length < 2) return 'Use at least two values for a pair search.';
    if (input.values.some((value, index) => index > 0 && value < input.values[index - 1])) return 'Values must be sorted in ascending order.';
  } else if (!bounded(input.left, 0, input.values.length) || !bounded(input.right, input.left, input.values.length)) {
    return 'Use a half-open range with 0 ≤ left ≤ right ≤ array length.';
  }
  return null;
}

export function parseWalkthroughDraft(kind: WalkthroughTopic, draft: WalkthroughDraft): { input: WalkthroughInput | null; error: string | null } {
  if (isExtraTopic(kind)) return parseExtra(kind, draft);
  if (Object.values(draft).some(value => value.length > 200)) return { input: null, error: 'Keep each input under 200 characters.' };
  let input: WalkthroughInput;
  if (kind === 'dsu') {
    const pieces = draft.edges.trim() ? draft.edges.split(',') : [];
    const edges: [number, number][] = [];
    for (const piece of pieces) {
      const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(piece);
      if (!match) return { input: null, error: 'Write union operations as 1-2, 2-3.' };
      edges.push([Number(match[1]), Number(match[2])]);
    }
    input = { kind, vertices: integer(draft.vertices), edges };
  } else if (kind === 'shortest-paths') {
    const pieces = draft.edges.trim() ? draft.edges.split(',') : [];
    const edges: [number, number, number][] = [];
    for (const piece of pieces) {
      const match = /^\s*(\d+)\s*-\s*(\d+)\s*:\s*(\d+)\s*$/.exec(piece);
      if (!match) return { input: null, error: 'Write weighted edges as 1-2:4, 2-3:0.' };
      edges.push([Number(match[1]), Number(match[2]), Number(match[3])]);
    }
    input = { kind, vertices: integer(draft.vertices), edges, start: integer(draft.start) };
  } else if (kind === 'graphs') {
    const pieces = draft.edges.trim() ? draft.edges.split(',') : [];
    const edges: [number, number][] = [];
    for (const piece of pieces) {
      const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(piece);
      if (!match) return { input: null, error: 'Write edges as 1-2, 2-3.' };
      edges.push([Number(match[1]), Number(match[2])]);
    }
    input = { kind, vertices: integer(draft.vertices), edges, start: integer(draft.start) };
  } else {
    const values = draft.values.trim() ? draft.values.split(',').map(integer) : [];
    input = kind === 'segment-tree' ? { kind, values, left: integer(draft.left), right: integer(draft.right),
      updateIndex: integer(draft.updateIndex), updateValue: integer(draft.updateValue) }
      : kind === 'prefix-sums' ? { kind, values, left: integer(draft.left), right: integer(draft.right) }
        : { kind, values, target: integer(draft.target) };
  }
  const error = validateWalkthroughInput(input);
  return { input: error ? null : input, error };
}

const cell = (label: string, value: string | number, tone: CellTone = 'muted'): TraceCell => ({ label, value: String(value), tone });
const fact = (label: string, value: string | number) => ({ label, value: String(value) });

function arrayRow(values: readonly number[], left: number, right: number, current = -1): TraceRow {
  return { label: 'Array', cells: values.map((value, index) => cell(`Index ${index}`, value,
    index === current ? 'current' : index >= left && index < right ? 'kept' : 'muted')) };
}

export function binarySearchTrace(input: ArraySearch): WalkthroughTrace<number> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { values, target } = input;
  let left = 0, right = values.length;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = -1) => steps.push({ title, explanation,
    facts: [fact('Search interval', `[${left}, ${right})`), fact('Target', target)], rows: [arrayRow(values, left, right, current)] });
  snapshot('Initialize the interval', 'Search the half-open interval from index 0 to the array length. The length is a valid insertion position.');
  while (left < right) {
    const middle = left + Math.floor((right - left) / 2);
    const value = values[middle];
    if (value < target) {
      left = middle + 1;
      snapshot('Move the left boundary', `Index ${middle} has ${value}, below ${target}. Every index through ${middle} is too small.`, middle);
    } else {
      right = middle;
      snapshot('Move the right boundary', `Index ${middle} has ${value}, at least ${target}. Keep searching left for the first qualifying position.`, middle);
    }
  }
  snapshot('Lower bound found', left < values.length ? `The first value at least ${target} is at index ${left}.` : `No value reaches ${target}; insert at index ${left}.`);
  return { invariant: 'Every index before left is below the target. Every index at or beyond right is at least the target. The first qualifying position stays between the boundaries.', steps, answer: left };
}

export function prefixSumTrace(input: PrefixQuery): WalkthroughTrace<number> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { values, left, right } = input;
  const prefix = [0];
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = -1) => steps.push({ title, explanation,
    facts: [fact('Query range', `[${left}, ${right})`), fact('Prefixes built', prefix.length)], rows: [
      { label: 'Array', cells: values.map((value, index) => cell(`Index ${index}`, value, index === current ? 'current' : 'muted')) },
      { label: 'Prefix sums', cells: Array.from({ length: values.length + 1 }, (_, index) =>
        cell(`P[${index}]`, index < prefix.length ? prefix[index] : '·', current >= 0 && index === current + 1 ? 'current' : index < prefix.length ? 'done' : 'muted')) },
    ] });
  snapshot('Start with zero', 'P[0] is the sum of zero elements. This also handles ranges starting at index 0.');
  for (let index = 0; index < values.length; index++) {
    const previous = prefix[index];
    prefix.push(previous + values[index]);
    snapshot('Extend the prefix', `P[${index + 1}] = ${previous} + (${values[index]}) = ${prefix[index + 1]}.`, index);
  }
  const answer = prefix[right] - prefix[left];
  snapshot('Subtract the prefixes', `The sum of [${left}, ${right}) is P[${right}] − P[${left}] = ${prefix[right]} − (${prefix[left]}) = ${answer}.`);
  return { invariant: 'P[i] is the sum of the first i elements. Subtracting P[left] from P[right] removes the elements before the query range.', steps, answer };
}

export function twoPointerTrace(input: PairSearch): WalkthroughTrace<[number, number] | null> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { values, target } = input;
  let left = 0, right = values.length - 1;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string) => steps.push({ title, explanation,
    facts: [fact('Left index', left), fact('Right index', right), fact('Target', target)],
    rows: [{ label: 'Array', cells: values.map((value, index) => cell(`Index ${index}`, value,
      index === left || index === right ? 'current' : index > left && index < right ? 'kept' : 'muted')) }] });
  snapshot('Place the pointers', 'Start at opposite ends of the sorted array. The two indices must be distinct.');
  while (left < right) {
    const sum = values[left] + values[right];
    if (sum === target) {
      snapshot('Pair found', `${values[left]} + ${values[right]} = ${target}. The indices are ${left} and ${right}.`);
      return { invariant: 'Any remaining solution uses two distinct indices between left and right. Sorted order lets us discard one endpoint after each comparison.', steps, answer: [left, right] };
    }
    if (sum < target) {
      const old = left++;
      snapshot('Advance the left pointer', `${values[old]} + ${values[right]} = ${sum}, below ${target}. Pairing index ${old} with any remaining value cannot reach the target.`);
    } else {
      const old = right--;
      snapshot('Move the right pointer', `${values[left]} + ${values[old]} = ${sum}, above ${target}. Pairing index ${old} with any remaining value is too large.`);
    }
  }
  snapshot('No pair found', 'The pointers meet or cross. No two distinct remaining indices can form the target.');
  return { invariant: 'Any remaining solution uses two distinct indices between left and right. Sorted order lets us discard one endpoint after each comparison.', steps, answer: null };
}

export function breadthFirstTrace(input: BreadthFirst): WalkthroughTrace<(number | null)[]> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { vertices, edges, start } = input;
  const adjacency: number[][] = Array.from({ length: vertices + 1 }, () => []);
  for (const [a, b] of edges) { adjacency[a].push(b); adjacency[b].push(a); }
  adjacency.forEach(neighbors => neighbors.sort((a, b) => a - b));
  const distance: (number | null)[] = Array(vertices + 1).fill(null);
  const parent: (number | null)[] = Array(vertices + 1).fill(null);
  const queue = [start];
  const processed = new Set<number>();
  distance[start] = 0;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = 0) => steps.push({ title, explanation,
    facts: [fact('Current vertex', current || '—'), fact('Processed', processed.size)], rows: [
      { label: 'Queue, front to back', cells: queue.map((vertex, index) => cell(index === 0 ? 'Front' : `Position ${index + 1}`, vertex, index === 0 ? 'current' : 'kept')) },
      { label: 'Vertices', cells: Array.from({ length: vertices }, (_, index) => {
        const vertex = index + 1;
        const d = distance[vertex];
        return cell(`Vertex ${vertex}`, d === null ? 'Unreached' : `Distance ${d}, parent ${parent[vertex] ?? '—'}`,
          vertex === current ? 'current' : processed.has(vertex) ? 'done' : d !== null ? 'kept' : 'muted');
      }) },
    ] });
  snapshot('Enqueue the start', `Mark vertex ${start} discovered with distance 0 and put it in the queue.`);
  while (queue.length) {
    const vertex = queue.shift()!;
    snapshot('Dequeue a vertex', `Remove ${vertex} from the front. Examine its neighbors in ascending order.`, vertex);
    for (const neighbor of adjacency[vertex]) {
      if (distance[neighbor] !== null) {
        snapshot('Skip a discovered neighbor', `Vertex ${neighbor} already has a distance. Do not enqueue it again.`, vertex);
      } else {
        distance[neighbor] = distance[vertex]! + 1;
        parent[neighbor] = vertex;
        queue.push(neighbor);
        snapshot('Discover a neighbor', `Mark ${neighbor} immediately, set its distance to ${distance[neighbor]} and parent to ${vertex}, then enqueue it.`, vertex);
      }
    }
    processed.add(vertex);
    snapshot('Finish the vertex', `All neighbors of ${vertex} have been examined.`, vertex);
  }
  snapshot('Traversal complete', 'The queue is empty. Unreached vertices are in other components and have no distance from the start.');
  return { invariant: 'The FIFO queue processes vertices in nondecreasing distance. Marking a vertex when it is enqueued prevents duplicate visits, and its first distance is shortest in an unweighted graph.', steps, answer: distance.slice(1) };
}

export function dijkstraTrace(input: Dijkstra): WalkthroughTrace<(number | null)[]> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { vertices, edges, start } = input;
  const distance: (number | null)[] = Array(vertices + 1).fill(null);
  const parent: (number | null)[] = Array(vertices + 1).fill(null);
  const settled = new Set<number>();
  const adjacency: [number, number][][] = Array.from({ length: vertices + 1 }, () => []);
  for (const [a, b, weight] of edges) { adjacency[a].push([b, weight]); adjacency[b].push([a, weight]); }
  adjacency.forEach(neighbors => neighbors.sort(([a], [b]) => a - b));
  distance[start] = 0;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = 0) => steps.push({
    title, explanation, facts: [fact('Current vertex', current || '—'), fact('Settled', settled.size)],
    rows: [{ label: 'Distances and parents', cells: Array.from({ length: vertices }, (_, i) => {
      const v = i + 1;
      return cell(`Vertex ${v}`, distance[v] === null ? 'Unknown' : `${distance[v]}, parent ${parent[v] ?? '—'}`,
        v === current ? 'current' : settled.has(v) ? 'done' : distance[v] !== null ? 'kept' : 'muted');
    }) }],
  });
  snapshot('Initialize distances', `The distance to ${start} is zero. All other distances are unknown.`);
  while (true) {
    let current = 0;
    for (let v = 1; v <= vertices; v++) {
      if (!settled.has(v) && distance[v] !== null && (!current || distance[v]! < distance[current]!)) current = v;
    }
    if (!current) break;
    settled.add(current);
    snapshot('Settle the nearest vertex', `Vertex ${current} has the smallest unsettled distance, ${distance[current]}. Nonnegative weights make this distance final.`, current);
    for (const [neighbor, weight] of adjacency[current]) {
      const candidate = distance[current]! + weight;
      if (!settled.has(neighbor) && (distance[neighbor] === null || candidate < distance[neighbor]!)) {
        distance[neighbor] = candidate;
        parent[neighbor] = current;
        snapshot('Improve a distance', `Going through ${current} reaches ${neighbor} at cost ${candidate} using edge weight ${weight}.`, current);
      } else {
        snapshot('Keep the current distance', `The route from ${current} to ${neighbor} costs ${candidate} and cannot improve its settled or recorded distance.`, current);
      }
    }
  }
  snapshot('Shortest paths complete', 'No reachable unsettled vertex remains. Unknown vertices are disconnected from the start.');
  return { invariant: 'A settled vertex has its shortest distance. Each tentative distance is the cost of a known route. Nonnegative edges make settling the smallest tentative distance safe.',
    steps, answer: distance.slice(1) };
}

export function coinChangeTrace(input: CoinChange): WalkthroughTrace<number | null> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { values, target } = input;
  const best: (number | null)[] = Array(target + 1).fill(null);
  best[0] = 0;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, amount: number, filled: number) => steps.push({
    title, explanation, facts: [fact('Amount', amount), fact('Target', target)],
    rows: [{ label: 'Minimum coins by amount', cells: best.map((value, index) =>
      cell(`Amount ${index}`, index > filled ? 'Pending' : value ?? 'Unreachable',
        index === amount ? 'current' : index <= filled ? 'done' : 'muted')) }],
  });
  snapshot('Initialize the base case', 'Zero needs zero coins. Each coin may be used any number of times.', 0, 0);
  for (let amount = 1; amount <= target; amount++) {
    const candidates = values.filter(coin => coin <= amount && best[amount - coin] !== null)
      .map(coin => ({ coin, count: best[amount - coin]! + 1 }));
    best[amount] = candidates.length ? Math.min(...candidates.map(candidate => candidate.count)) : null;
    snapshot('Compute the next amount', candidates.length
      ? `Try a final coin from the available values. ${candidates.map(({ coin, count }) => `coin ${coin}: ${count} total`).join(', ')}. The minimum is ${best[amount]}.`
      : `No final coin can reach ${amount} from an already reachable amount.`, amount, amount);
  }
  snapshot('Read the result', best[target] === null ? 'The target is unreachable with these coins.'
    : `The target needs at least ${best[target]} coins.`, target, target);
  return { invariant: 'After processing amount x, each entry through x is the minimum number of coins for that amount, or unreachable. Every possible last coin is considered.',
    steps, answer: best[target] };
}

export function disjointSetTrace(input: DisjointSets): WalkthroughTrace<number[][]> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const parent = Array.from({ length: input.vertices + 1 }, (_, i) => i);
  const size = Array<number>(input.vertices + 1).fill(1);
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = 0) => steps.push({
    title, explanation, facts: [fact('Components', size.slice(1).filter(n => n > 0).length)],
    rows: [{ label: 'Parent and root size', cells: parent.slice(1).map((p, i) => {
      const v = i + 1;
      return cell(`Vertex ${v}`, p === v ? `Root, size ${size[v]}` : `Parent ${p}`,
        v === current ? 'current' : p === v ? 'done' : 'kept');
    }) }],
  });
  const root = (v: number) => { while (parent[v] !== v) v = parent[v]; return v; };
  const find = (v: number) => {
    const r = root(v);
    snapshot('Find a root', `Vertex ${v} belongs to the component rooted at ${r}.`, v);
    while (parent[v] !== v) {
      const next = parent[v];
      if (parent[v] !== r) {
        parent[v] = r;
        snapshot('Compress a path', `Point vertex ${v} directly to root ${r}.`, v);
      }
      v = next;
    }
    return r;
  };
  snapshot('Initialize separate sets', 'Each vertex starts as its own root with size one.');
  for (const [a, b] of input.edges) {
    const x = find(a), y = find(b);
    if (x === y) { snapshot('Skip a redundant union', `${a} and ${b} already share a root.`, x); continue; }
    const winner = size[x] >= size[y] ? x : y, loser = winner === x ? y : x;
    parent[loser] = winner;
    size[winner] += size[loser];
    size[loser] = 0;
    snapshot('Merge the components', `Attach root ${loser} to root ${winner}, the root of the larger or equal component.`, winner);
  }
  const groups = new Map<number, number[]>();
  for (let v = 1; v <= input.vertices; v++) {
    const r = root(v);
    groups.set(r, [...(groups.get(r) ?? []), v]);
  }
  snapshot('Components complete', 'Vertices with the same root belong to the same component.');
  return { invariant: 'Every vertex reaches exactly one root. Root sizes count their vertices. Union by size and path compression keep future searches short.',
    steps, answer: [...groups.values()].sort((a, b) => a[0] - b[0]) };
}

export function segmentTreeTrace(input: SegmentTree): WalkthroughTrace<{ before: number; after: number }> {
  const error = validateWalkthroughInput(input);
  if (error) throw new RangeError(error);
  const { values, left, right, updateIndex, updateValue } = input;
  let size = 1;
  while (size < values.length) size *= 2;
  const tree: (number | null)[] = Array(2 * size).fill(null);
  for (let i = 0; i < size; i++) tree[size + i] = values[i] ?? 0;
  const steps: TraceStep[] = [];
  const snapshot = (title: string, explanation: string, current = 0, total: number | null = null) => {
    const rows: TraceRow[] = [];
    for (let first = 1; first < 2 * size; first *= 2) {
      const span = size / first;
      rows.push({ label: `Tree level ${Math.log2(first)}`, cells: Array.from({ length: first }, (_, offset) => {
        const node = first + offset, l = offset * span, r = l + span;
        return cell(`[${l}, ${r})`, tree[node] ?? 'Pending', node === current ? 'current' : tree[node] === null ? 'muted' : 'done');
      }) });
    }
    steps.push({ title, explanation, facts: [fact('Query range', `[${left}, ${right})`), fact('Running sum', total ?? '—')], rows });
  };
  snapshot('Initialize leaves', 'Each leaf stores one array value. Padding leaves contain zero.');
  for (let node = size - 1; node >= 1; node--) {
    tree[node] = tree[node * 2]! + tree[node * 2 + 1]!;
    snapshot('Build a parent', `Add the two child sums to get ${tree[node]}.`, node);
  }
  const query = (label: string) => {
    let l = left + size, r = right + size, sum = 0;
    while (l < r) {
      if (l % 2 === 1) {
        sum += tree[l]!;
        snapshot(label, `Include the node covering the left boundary. Its sum is ${tree[l]}.`, l, sum);
        l++;
      }
      if (r % 2 === 1) {
        r--;
        sum += tree[r]!;
        snapshot(label, `Include the node covering the right boundary. Its sum is ${tree[r]}.`, r, sum);
      }
      l = Math.floor(l / 2); r = Math.floor(r / 2);
    }
    snapshot(label + ' complete', `The range sum is ${sum}.`, 0, sum);
    return sum;
  };
  const before = query('Query before update');
  let node = size + updateIndex;
  tree[node] = updateValue;
  snapshot('Update a leaf', `Set index ${updateIndex} to ${updateValue}.`, node);
  while (node > 1) {
    node = Math.floor(node / 2);
    tree[node] = tree[node * 2]! + tree[node * 2 + 1]!;
    snapshot('Update an ancestor', `Recompute the parent from its children to get ${tree[node]}.`, node);
  }
  const after = query('Query after update');
  return { invariant: 'Each node stores the sum of its half-open interval. A point update changes only the leaf and its ancestors. A range query combines disjoint nodes.',
    steps, answer: { before, after } };
}

export function buildWalkthrough(input: WalkthroughInput): WalkthroughTrace {
  if (isExtraInput(input)) return extraTrace(input);
  switch (input.kind) {
    case 'binary-search': return binarySearchTrace(input);
    case 'prefix-sums': return prefixSumTrace(input);
    case 'two-pointers': return twoPointerTrace(input);
    case 'graphs': return breadthFirstTrace(input);
    case 'shortest-paths': return dijkstraTrace(input);
    case 'dp': return coinChangeTrace(input);
    case 'dsu': return disjointSetTrace(input);
    case 'segment-tree': return segmentTreeTrace(input);
  }
}
