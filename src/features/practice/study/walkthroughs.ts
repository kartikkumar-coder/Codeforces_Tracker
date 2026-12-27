export const WALKTHROUGH_TOPICS = ['binary-search', 'prefix-sums', 'two-pointers', 'graphs'] as const;
export type WalkthroughTopic = typeof WALKTHROUGH_TOPICS[number];

type ArraySearch = { kind: 'binary-search'; values: readonly number[]; target: number };
type PrefixQuery = { kind: 'prefix-sums'; values: readonly number[]; left: number; right: number };
type PairSearch = { kind: 'two-pointers'; values: readonly number[]; target: number };
type BreadthFirst = { kind: 'graphs'; vertices: number; edges: readonly (readonly [number, number])[]; start: number };
export type WalkthroughInput = ArraySearch | PrefixQuery | PairSearch | BreadthFirst;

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

export interface WalkthroughPreset { name: string; input: WalkthroughInput }
export const WALKTHROUGH_PRESETS: Record<WalkthroughTopic, readonly WalkthroughPreset[]> = {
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
};

export interface WalkthroughDraft {
  values: string; target: string; left: string; right: string;
  vertices: string; edges: string; start: string;
}

export function draftFromInput(input: WalkthroughInput): WalkthroughDraft {
  const draft = { values: '', target: '', left: '', right: '', vertices: '', edges: '', start: '' };
  switch (input.kind) {
    case 'binary-search': case 'two-pointers':
      return { ...draft, values: input.values.join(', '), target: String(input.target) };
    case 'prefix-sums':
      return { ...draft, values: input.values.join(', '), left: String(input.left), right: String(input.right) };
    case 'graphs':
      return { ...draft, vertices: String(input.vertices), edges: input.edges.map(([a, b]) => `${a}-${b}`).join(', '), start: String(input.start) };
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
  if (Object.values(draft).some(value => value.length > 200)) return { input: null, error: 'Keep each input under 200 characters.' };
  let input: WalkthroughInput;
  if (kind === 'graphs') {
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
    input = kind === 'prefix-sums' ? { kind, values, left: integer(draft.left), right: integer(draft.right) }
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

export function buildWalkthrough(input: WalkthroughInput): WalkthroughTrace {
  switch (input.kind) {
    case 'binary-search': return binarySearchTrace(input);
    case 'prefix-sums': return prefixSumTrace(input);
    case 'two-pointers': return twoPointerTrace(input);
    case 'graphs': return breadthFirstTrace(input);
  }
}
