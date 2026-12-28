import { describe, expect, it } from 'vitest';
import {
  binarySearchTrace, breadthFirstTrace, buildWalkthrough, coinChangeTrace, dijkstraTrace, disjointSetTrace, draftFromInput, parseWalkthroughDraft,
  nextStepQuestion, prefixSumTrace, segmentTreeTrace, twoPointerTrace, validateWalkthroughInput, WALKTHROUGH_PRESETS, WALKTHROUGH_TOPICS,
} from '@/features/practice/study/walkthroughs';

// A fixed seed keeps failures reproducible without relying on random test order.
function numbers(seed: number) {
  let state = seed;
  return (max: number) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
}

describe('algorithm walkthrough traces', () => {
  it('offers distinct prediction choices for every eligible step', () => {
    for (const topic of WALKTHROUGH_TOPICS) for (const preset of WALKTHROUGH_PRESETS[topic]) {
      const trace = buildWalkthrough(preset.input);
      for (let step = 0; step < trace.steps.length; step++) {
        const question = nextStepQuestion(trace, step);
        if (!question) continue;
        expect(new Set(question.options).size).toBe(question.options.length);
        expect(question.options.length).toBeGreaterThanOrEqual(2);
        expect(question.answer).toBe(trace.steps[step + 1].title);
        expect(question.options).toContain(question.answer);
        expect(question.explanation).toBe(trace.steps[step + 1].explanation);
      }
      expect(nextStepQuestion(trace, trace.steps.length - 1)).toBeNull();
    }
  });

  it('matches graph components after repeated and self unions', () => {
    const next = numbers(745);
    for (let trial = 0; trial < 200; trial++) {
      const vertices = 1 + next(8);
      const edges: [number, number][] = Array.from({ length: next(13) }, () => [1 + next(vertices), 1 + next(vertices)]);
      const neighbors = Array.from({ length: vertices + 1 }, () => [] as number[]);
      for (const [a, b] of edges) { neighbors[a].push(b); neighbors[b].push(a); }
      const seen = new Set<number>(), groups: number[][] = [];
      for (let v = 1; v <= vertices; v++) {
        if (seen.has(v)) continue;
        const group: number[] = [], queue = [v];
        seen.add(v);
        while (queue.length) {
          const x = queue.shift()!;
          group.push(x);
          for (const y of neighbors[x]) if (!seen.has(y)) { seen.add(y); queue.push(y); }
        }
        groups.push(group.sort((a, b) => a - b));
      }
      expect(disjointSetTrace({ kind: 'dsu', vertices, edges }).answer).toEqual(groups);
    }
    const draft = draftFromInput(WALKTHROUGH_PRESETS.dsu[0].input);
    expect(parseWalkthroughDraft('dsu', { ...draft, edges: '1-9' }).error).toBeTruthy();
    expect(disjointSetTrace({ kind: 'dsu', vertices: 1, edges: [[1, 1]] }).answer).toEqual([[1]]);
  });

  it('matches direct range sums before and after point updates', () => {
    const next = numbers(987);
    for (let trial = 0; trial < 200; trial++) {
      const values = Array.from({ length: 1 + next(8) }, () => next(21) - 10);
      const left = next(values.length + 1), right = left + next(values.length - left + 1);
      const updateIndex = next(values.length), updateValue = next(21) - 10;
      const sum = (array: number[]) => array.slice(left, right).reduce((a, b) => a + b, 0);
      const before = sum(values), updated = [...values];
      updated[updateIndex] = updateValue;
      expect(segmentTreeTrace({ kind: 'segment-tree', values, left, right, updateIndex, updateValue }).answer)
        .toEqual({ before, after: sum(updated) });
    }
    const draft = draftFromInput(WALKTHROUGH_PRESETS['segment-tree'][0].input);
    expect(parseWalkthroughDraft('segment-tree', { ...draft, updateIndex: '99' }).error).toBeTruthy();
    expect(parseWalkthroughDraft('segment-tree', { ...draft, left: '3', right: '1' }).error).toBeTruthy();
  });

  it('matches all-pairs distances for weighted graphs, including zero edges and disconnected vertices', () => {
    const next = numbers(2027);
    for (let trial = 0; trial < 200; trial++) {
      const vertices = 1 + next(7), start = 1 + next(vertices);
      const edges: [number, number, number][] = [];
      for (let a = 1; a <= vertices; a++) for (let b = a + 1; b <= vertices; b++) {
        if (edges.length < 12 && next(3) !== 0) edges.push([a, b, next(6)]);
      }
      const distances = Array.from({ length: vertices }, (_, a) => Array.from({ length: vertices }, (_, b) => a === b ? 0 : Infinity));
      for (const [a, b, w] of edges) distances[a - 1][b - 1] = distances[b - 1][a - 1] = w;
      for (let k = 0; k < vertices; k++) for (let i = 0; i < vertices; i++) for (let j = 0; j < vertices; j++) {
        distances[i][j] = Math.min(distances[i][j], distances[i][k] + distances[k][j]);
      }
      expect(dijkstraTrace({ kind: 'shortest-paths', vertices, edges, start }).answer)
        .toEqual(distances[start - 1].map(value => Number.isFinite(value) ? value : null));
    }
    const draft = draftFromInput(WALKTHROUGH_PRESETS['shortest-paths'][0].input);
    for (const edges of ['1-2:-1', '1-2:21', '1-2:1, 2-1:2', '1-1:0', '1-8:3']) {
      expect(parseWalkthroughDraft('shortest-paths', { ...draft, edges }).error).toBeTruthy();
    }
  });

  it('matches breadth-first enumeration for reusable coins and handles unreachable amounts', () => {
    const next = numbers(322);
    for (let trial = 0; trial < 200; trial++) {
      const values = [...new Set(Array.from({ length: 1 + next(6) }, () => 1 + next(10)))];
      const target = next(21);
      const queue: [number, number][] = [[0, 0]], visited = new Set([0]);
      let expected: number | null = null;
      while (queue.length) {
        const [amount, count] = queue.shift()!;
        if (amount === target) { expected = count; break; }
        for (const value of values) {
          const nextAmount = amount + value;
          if (nextAmount <= target && !visited.has(nextAmount)) {
            visited.add(nextAmount); queue.push([nextAmount, count + 1]);
          }
        }
      }
      expect(coinChangeTrace({ kind: 'dp', values, target }).answer).toBe(expected);
    }
    const draft = draftFromInput(WALKTHROUGH_PRESETS.dp[0].input);
    for (const values of ['', '1,1', '0,2', '11']) expect(parseWalkthroughDraft('dp', { ...draft, values }).error).toBeTruthy();
    expect(parseWalkthroughDraft('dp', { ...draft, target: '21' }).error).toBeTruthy();
    expect(coinChangeTrace({ kind: 'dp', values: [1, 3, 4], target: 6 }).answer).toBe(2);
  });

  it('round-trips every preset and rejects invalid custom inputs', () => {
    for (const topic of WALKTHROUGH_TOPICS) for (const preset of WALKTHROUGH_PRESETS[topic]) {
      expect(validateWalkthroughInput(preset.input)).toBeNull();
      expect(parseWalkthroughDraft(topic, draftFromInput(preset.input))).toEqual({ input: preset.input, error: null });
      expect(buildWalkthrough(preset.input).steps.length).toBeGreaterThan(0);
    }
    const binary = draftFromInput(WALKTHROUGH_PRESETS['binary-search'][0].input);
    for (const values of ['3, 1', '1,,2', '1.5', '100', '1'.repeat(201)]) {
      expect(parseWalkthroughDraft('binary-search', { ...binary, values }).error).toBeTruthy();
    }
    const graph = draftFromInput(WALKTHROUGH_PRESETS.graphs[0].input);
    for (const edges of ['1-2, 2-1', '1-1', '1-9', '1-2,', '1:2']) {
      expect(parseWalkthroughDraft('graphs', { ...graph, edges }).error).toBeTruthy();
    }
    expect(() => binarySearchTrace({ kind: 'binary-search', values: [2, 1], target: 1 })).toThrow(RangeError);
    expect(parseWalkthroughDraft('prefix-sums', { ...binary, left: '2', right: '1' }).error).toBeTruthy();
  });

  it('matches independent linear lower bounds and preserves the interval invariant', () => {
    const next = numbers(217);
    for (let trial = 0; trial < 300; trial++) {
      const values = Array.from({ length: next(11) }, () => next(11) - 5).sort((a, b) => a - b);
      const target = next(15) - 7;
      const trace = binarySearchTrace({ kind: 'binary-search', values, target });
      const first = values.findIndex(value => value >= target);
      expect(trace.answer).toBe(first < 0 ? values.length : first);
      for (const step of trace.steps) {
        const match = /^\[(\d+), (\d+)\)$/.exec(step.facts[0].value)!;
        const left = Number(match[1]), right = Number(match[2]);
        expect(values.slice(0, left).every(value => value < target)).toBe(true);
        expect(values.slice(right).every(value => value >= target)).toBe(true);
      }
    }
  });

  it('matches direct range sums including negatives and empty ranges', () => {
    const next = numbers(411);
    for (let trial = 0; trial < 300; trial++) {
      const values = Array.from({ length: next(11) }, () => next(21) - 10);
      const left = next(values.length + 1), right = left + next(values.length - left + 1);
      const trace = prefixSumTrace({ kind: 'prefix-sums', values, left, right });
      expect(trace.answer).toBe(values.slice(left, right).reduce((sum, value) => sum + value, 0));
      const final = trace.steps.at(-1)!.rows[1].cells.map(item => Number(item.value));
      expect(final).toEqual(Array.from({ length: values.length + 1 }, (_, i) => values.slice(0, i).reduce((a, b) => a + b, 0)));
    }
  });

  it('finds a distinct pair exactly when exhaustive search finds one', () => {
    const next = numbers(918);
    for (let trial = 0; trial < 300; trial++) {
      const values = Array.from({ length: 2 + next(9) }, () => next(11) - 5).sort((a, b) => a - b);
      const target = next(21) - 10;
      const pairs = values.flatMap((a, i) => values.flatMap((b, j) => i < j && a + b === target ? [[i, j]] : []));
      const trace = twoPointerTrace({ kind: 'two-pointers', values, target });
      if (pairs.length) expect(pairs).toContainEqual(trace.answer);
      else expect(trace.answer).toBeNull();
    }
  });

  it('matches independent all-pairs shortest distances on undirected graphs', () => {
    const next = numbers(1729);
    for (let trial = 0; trial < 200; trial++) {
      const vertices = 1 + next(8), start = 1 + next(vertices);
      const edges: [number, number][] = [];
      for (let a = 1; a <= vertices; a++) for (let b = a + 1; b <= vertices; b++) {
        if (edges.length < 16 && next(3) === 0) edges.push([a, b]);
      }
      const distances = Array.from({ length: vertices }, (_, a) => Array.from({ length: vertices }, (_, b) => a === b ? 0 : Infinity));
      for (const [a, b] of edges) distances[a - 1][b - 1] = distances[b - 1][a - 1] = 1;
      for (let k = 0; k < vertices; k++) for (let i = 0; i < vertices; i++) for (let j = 0; j < vertices; j++) {
        distances[i][j] = Math.min(distances[i][j], distances[i][k] + distances[k][j]);
      }
      const trace = breadthFirstTrace({ kind: 'graphs', vertices, edges, start });
      expect(trace.answer).toEqual(distances[start - 1].map(distance => Number.isFinite(distance) ? distance : null));
      for (const step of trace.steps) {
        const queue = step.rows[0].cells.map(item => item.value);
        expect(new Set(queue).size).toBe(queue.length);
      }
    }
  });
});
