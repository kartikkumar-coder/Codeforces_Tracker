import { describe, expect, it } from 'vitest';
import { buildWalkthrough, draftFromInput, parseWalkthroughDraft, WALKTHROUGH_PRESETS, WALKTHROUGH_TOPICS } from '@/features/practice/study/walkthroughs';
import { EXTRA_TOPICS } from '@/features/practice/study/extraWalkthroughs';
import { MORE_TOPICS } from '@/features/practice/study/moreWalkthroughs';
import { WALKTHROUGH_DETAILS } from '@/features/practice/study/walkthroughDetails';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

function random(seed: number) {
  let state = seed;
  return (n: number) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % n; };
}

describe('additional algorithm walkthroughs', () => {
  it('covers every curriculum topic exactly once', () => {
    expect([...WALKTHROUGH_TOPICS].sort()).toEqual(PRACTICE_TOPICS.map(topic => topic.id).sort());
    for (const topic of WALKTHROUGH_TOPICS) {
      expect(WALKTHROUGH_DETAILS[topic].name).toBeTruthy();
      expect(WALKTHROUGH_DETAILS[topic].time).toContain('O(');
    }
  });
  it('round-trips all examples and rejects invalid inputs', () => {
    for (const topic of EXTRA_TOPICS) for (const { input } of WALKTHROUGH_PRESETS[topic]) {
      expect(parseWalkthroughDraft(topic, draftFromInput(input))).toEqual({ input, error: null });
    }
    const strings = draftFromInput(WALKTHROUGH_PRESETS.strings[0].input);
    expect(parseWalkthroughDraft('strings', { ...strings, target: '' }).error).toBeTruthy();
    const gcd = draftFromInput(WALKTHROUGH_PRESETS['number-theory'][0].input);
    expect(parseWalkthroughDraft('number-theory', { ...gcd, left: '0', right: '0' }).error).toBeTruthy();
    const intervals = draftFromInput(WALKTHROUGH_PRESETS.greedy[0].input);
    expect(parseWalkthroughDraft('greedy', { ...intervals, edges: '4-2' }).error).toBeTruthy();
    expect(parseWalkthroughDraft('sorting', { ...intervals, values: '1,,2' }).error).toBeTruthy();
  });

  it('matches independent sorting, substring and divisor calculations', () => {
    const next = random(503);
    for (let trial = 0; trial < 250; trial++) {
      const values = Array.from({ length: 1 + next(8) }, () => next(19) - 9);
      expect(buildWalkthrough({ kind: 'sorting', values }).answer).toEqual([...values].sort((a, b) => a - b));
      const word = (length: number) => Array.from({ length }, () => 'abc'[next(3)]).join('');
      const text = word(1 + next(12)), pattern = word(1 + next(6));
      const matches = Array.from({ length: text.length }, (_, i) => i).filter(i => text.startsWith(pattern, i));
      expect(buildWalkthrough({ kind: 'strings', text, pattern }).answer).toEqual(matches);
      const a = 1 + next(99), b = next(100);
      let divisor = 1;
      for (let d = 1; d <= Math.max(a, b); d++) if (a % d === 0 && b % d === 0) divisor = d;
      expect(buildWalkthrough({ kind: 'number-theory', a, b }).answer).toBe(divisor);
    }
    expect(buildWalkthrough({ kind: 'strings', text: 'aaaa', pattern: 'aa' }).answer).toEqual([0, 1, 2]);
  });

  it('selects a maximum number of nonoverlapping intervals', () => {
    const next = random(842);
    for (let trial = 0; trial < 150; trial++) {
      const intervals: [number, number][] = Array.from({ length: next(9) }, () => {
        const start = next(15);
        return [start, start + 1 + next(20 - start)];
      });
      let maximum = 0;
      for (let mask = 0; mask < 1 << intervals.length; mask++) {
        const subset = intervals.filter((_, i) => (mask & (1 << i)) !== 0).sort((a, b) => a[0] - b[0]);
        if (subset.every((item, i) => i === 0 || subset[i - 1][1] <= item[0])) maximum = Math.max(maximum, subset.length);
      }
      const selected = buildWalkthrough({ kind: 'greedy', intervals }).answer as number[];
      expect(selected).toHaveLength(maximum);
      expect(selected.every((index, i) => i === 0 || intervals[selected[i - 1]][1] <= intervals[index][0])).toBe(true);
    }
  });

  it('round-trips every remaining topic and rejects malformed inputs', () => {
    for (const topic of MORE_TOPICS) for (const { input } of WALKTHROUGH_PRESETS[topic]) {
      expect(parseWalkthroughDraft(topic, draftFromInput(input))).toEqual({ input, error: null });
      expect(buildWalkthrough(input).steps.length).toBeGreaterThan(0);
    }
    const tree = draftFromInput(WALKTHROUGH_PRESETS.trees[0].input);
    expect(parseWalkthroughDraft('trees', { ...tree, edges: '1-2, 2-1, 3-4, 4-5' }).error).toBeTruthy();
    const choose = draftFromInput(WALKTHROUGH_PRESETS.combinatorics[0].input);
    expect(parseWalkthroughDraft('combinatorics', { ...choose, left: '2', right: '3' }).error).toBeTruthy();
  });

  it('matches independent counting, pair enumeration and subset enumeration', () => {
    const next = random(441);
    for (let trial = 0; trial < 150; trial++) {
      const digits = Array.from({ length: 2 + next(5) }, () => 1 + next(9));
      const target = next(19);
      expect(buildWalkthrough({ kind: 'implementation', values: digits, target: target % 10 }).answer)
        .toBe(digits.filter(x => x === target % 10).length);
      const pairs = digits.flatMap((a, i) => digits.flatMap((b, j) => i < j && a + b === target ? [[i, j]] : []));
      expect(buildWalkthrough({ kind: 'brute-force', values: digits, target }).answer).toEqual(pairs);
      const subsets: number[][] = [];
      for (let mask = 0; mask < 1 << digits.length; mask++) {
        const indices = digits.map((_, i) => i).filter(i => (mask & (1 << i)) !== 0);
        if (indices.reduce((sum, i) => sum + digits[i], 0) === target) subsets.push(indices);
      }
      const actual = buildWalkthrough({ kind: 'backtracking', values: digits, target }).answer as number[][];
      expect(actual.map(x => x.join(',')).sort()).toEqual(subsets.map(x => x.join(',')).sort());
    }
  });

  it('checks stack and queue order, masks, combinations and merge sort', () => {
    expect(buildWalkthrough({ kind: 'data-structures', operations: [null, 1, 2, null, 3] }).answer)
      .toEqual({ stack: [1, 3], queue: [2, 3] });
    for (let n = 0; n <= 5; n++) {
      const masks = buildWalkthrough({ kind: 'bitmasks', n }).answer as number[][];
      expect(masks).toHaveLength(2 ** n);
      expect(new Set(masks.map(x => x.join(','))).size).toBe(2 ** n);
      for (let k = 0; k <= n; k++) {
        expect(buildWalkthrough({ kind: 'combinatorics', n, k }).answer).toBe(masks.filter(x => x.length === k).length);
      }
    }
    const next = random(312);
    for (let trial = 0; trial < 100; trial++) {
      const values = Array.from({ length: 1 + next(8) }, () => next(199) - 99);
      expect(buildWalkthrough({ kind: 'divide-conquer', values }).answer).toEqual([...values].sort((a, b) => a - b));
    }
  });

  it('computes rooted subtree sizes for different roots', () => {
    const edges: [number, number][] = [[1, 2], [2, 3], [2, 4], [4, 5]];
    expect(buildWalkthrough({ kind: 'trees', vertices: 5, edges, start: 1 }).answer).toEqual([5, 4, 1, 2, 1]);
    expect(buildWalkthrough({ kind: 'trees', vertices: 5, edges, start: 4 }).answer).toEqual([1, 3, 1, 5, 1]);
    expect(buildWalkthrough({ kind: 'trees', vertices: 1, edges: [], start: 1 }).answer).toEqual([1]);
  });
});
