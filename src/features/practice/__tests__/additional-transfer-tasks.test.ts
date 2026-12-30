import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { ADDITIONAL_TRANSFER_EXAMPLES } from '@/features/practice/model/transferExamples';
import { TRANSFER_TASKS, TRANSFER_TOPICS } from '@/features/practice/model/transferTask';

// Small, independent reference calculations for the public test inputs.
function reference(topic: string, input: string): string {
  const tokens = input.trim().split(/\s+/);
  const word = () => tokens.shift()!;
  const number = () => Number(word());
  const numbers = (n: number) => Array.from({ length: n }, number);
  if (topic === 'strings') {
    const a = word(), b = word();
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return String(i);
  }
  if (topic === 'data-structures') {
    const s = word(), stack: string[] = [];
    let depth = 0;
    for (const c of s) {
      if ('([{'.includes(c)) { stack.push(c); depth = Math.max(depth, stack.length); }
      else if (stack.pop() !== ({ ')': '(', ']': '[', '}': '{' } as Record<string, string>)[c]) return '-1';
    }
    return String(stack.length ? -1 : depth);
  }
  const n = number();
  switch (topic) {
    case 'brute-force': {
      const target = number(), a = numbers(n);
      let count = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (a[i] + a[j] === target) count++;
      return String(count);
    }
    case 'two-pointers': {
      const budget = number(), a = numbers(n);
      let best = 0;
      for (let l = 0; l < n; l++) {
        let sum = 0;
        for (let r = l; r < n; r++) { sum += a[r]; if (sum <= budget) best = Math.max(best, r - l + 1); }
      }
      return String(best);
    }
    case 'greedy': {
      const bookings = Array.from({ length: n }, () => [number(), number()]);
      let best = 0;
      for (let mask = 0; mask < 2 ** n; mask++) {
        const chosen = bookings.filter((_, i) => (mask & (1 << i)) !== 0);
        if (chosen.every(([a, b], i) => chosen.slice(i + 1).every(([c, d]) => b <= c || d <= a)))
          best = Math.max(best, chosen.length);
      }
      return String(best);
    }
    case 'backtracking': {
      const target = number(), a = numbers(n);
      let count = 0;
      for (let mask = 0; mask < 2 ** n; mask++)
        if (a.reduce((sum, x, i) => sum + ((mask & (1 << i)) ? x : 0), 0) === target) count++;
      return String(count);
    }
    case 'number-theory': {
      const gcd = (a: number, b: number): number => b === 0 ? a : gcd(b, a % b);
      return Array.from({ length: n }, () => gcd(number(), number())).join('\n');
    }
    case 'trees': {
      const parent = [0, 0, ...numbers(n - 1)], sizes = Array<number>(n + 1).fill(0);
      for (let v = 1; v <= n; v++) {
        let x = v, steps = 0;
        while (x !== 0) { sizes[x]++; x = parent[x]; if (++steps > n) throw new Error('Invalid tree'); }
      }
      return sizes.slice(1).join(' ');
    }
    case 'shortest-paths': {
      const m = number(), d = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => i === j ? 0 : Infinity));
      for (let i = 0; i < m; i++) { const u = number() - 1, v = number() - 1, w = number(); d[u][v] = Math.min(d[u][v], w); }
      for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
        d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
      return String(Number.isFinite(d[0][n - 1]) ? d[0][n - 1] : -1);
    }
    case 'dsu': {
      const q = number(), groups = Array.from({ length: n }, (_, i) => new Set([i + 1])), out: string[] = [];
      for (let i = 0; i < q; i++) {
        const op = word(), a = number(), b = number(), ga = groups[a - 1], gb = groups[b - 1];
        if (op === 'Q') out.push(ga.has(b) ? 'YES' : 'NO');
        else if (ga !== gb) { for (const x of gb) ga.add(x); for (const x of ga) groups[x - 1] = ga; }
      }
      return out.join('\n');
    }
    case 'dp': {
      const target = number(), coins = numbers(n), seen = new Set([0]);
      let frontier = [0];
      for (let count = 0; frontier.length; count++) {
        if (frontier.includes(target)) return String(count);
        const next: number[] = [];
        for (const x of frontier) for (const coin of coins) if (x + coin <= target && !seen.has(x + coin)) {
          seen.add(x + coin); next.push(x + coin);
        }
        frontier = next;
      }
      return '-1';
    }
    case 'bitmasks': {
      const m = number(), a = numbers(n);
      let count = 0;
      for (let mask = 0; mask < 2 ** n; mask++) {
        const combined = a.reduce((v, x, i) => v | ((mask & (1 << i)) ? x : 0), 0);
        if (combined === 2 ** m - 1) count++;
      }
      return String(count);
    }
    case 'combinatorics': {
      const k = number();
      let value = 1n;
      for (let i = 1; i <= k; i++) value = value * BigInt(n - i + 1) / BigInt(i);
      return String(value % 1000000007n);
    }
    case 'segment-tree': {
      const q = number(), a = numbers(n), out: number[] = [];
      for (let i = 0; i < q; i++) {
        const op = word(), x = number(), y = number();
        if (op === 'U') a[x - 1] = y;
        else out.push(a.slice(x - 1, y).reduce((sum, v) => sum + v, 0));
      }
      return out.join('\n');
    }
    case 'divide-conquer': {
      const a = numbers(n);
      let count = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (a[i] > a[j]) count++;
      return String(count);
    }
    default: throw new Error('Missing reference for ' + topic);
  }
}

describe('extended transfer curriculum', () => {
  it('covers every curriculum topic with a valid completion step and task', () => {
    expect([...TRANSFER_TOPICS].sort()).toEqual(PRACTICE_TOPICS.map(topic => topic.id).sort());
    for (const topic of TRANSFER_TOPICS) expect(TRANSFER_TASKS[topic].checks.length).toBeGreaterThan(0);
    for (const example of Object.values(ADDITIONAL_TRANSFER_EXAMPLES)) {
      expect(new Set(example.options).size).toBe(example.options.length);
      expect(example.correct).toBeGreaterThanOrEqual(0);
      expect(example.correct).toBeLessThan(example.options.length);
    }
  });

  it('checks every new example and additional case against its reference', () => {
    for (const topic of Object.keys(ADDITIONAL_TRANSFER_EXAMPLES)) {
      const task = TRANSFER_TASKS[topic as keyof typeof ADDITIONAL_TRANSFER_EXAMPLES];
      for (const [input, expected] of [...task.examples, ...task.checks])
        expect(reference(topic, input), topic + ': ' + input).toBe(expected.trim());
    }
  });
});
