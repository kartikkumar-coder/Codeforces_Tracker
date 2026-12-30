import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceTransfer, parseTransfer, readTransfer, removeTransfer, saveTransfer, TRANSFER_DELAY,
  TRANSFER_TASKS, transferCases, transferKey } from '@/features/practice/model/transferTask';
import { installTransferStorage } from './transfer-fixture';

beforeEach(installTransferStorage);

describe('delayed transfer evidence', () => {
  it('requires a full delay and records hints, runs and completion separately', () => {
    const scheduled = advanceTransfer(null, { type: 'schedule' }, 1000)!;
    expect(advanceTransfer(scheduled, { type: 'start' }, 1000 + TRANSFER_DELAY - 1)).toBe(scheduled);
    const started = advanceTransfer(scheduled, { type: 'start' }, scheduled.dueAt)!;
    expect(advanceTransfer(started, { type: 'complete' }, started.dueAt)).toBe(started);
    const hinted = advanceTransfer(started, { type: 'hint' }, started.dueAt)!;
    const ran = advanceTransfer(hinted, { type: 'run' }, started.dueAt + 20)!;
    const done = advanceTransfer(ran, { type: 'complete' }, started.dueAt + 50)!;
    expect(done).toMatchObject({ hintsUsed: 1, runs: 1, completedAt: started.dueAt + 50 });
    expect(parseTransfer(done)).toEqual(done);
    expect(advanceTransfer(done, { type: 'run' }, started.dueAt + 60)).toBe(done);
    expect(parseTransfer({ ...done, dueAt: 0 })).toBeNull();
  });

  it('isolates profiles, rejects stale writes and preserves corrupt data', () => {
    const first = saveTransfer('one', 'sorting', null, { type: 'schedule' }, 1000).progress!;
    expect(readTransfer('two', 'sorting').progress).toBeNull();
    expect(saveTransfer('one', 'sorting', null, { type: 'schedule' }, 2000).error).toMatch(/another tab/);
    expect(removeTransfer('one', 'sorting', { ...first, revision: 3 })).toMatch(/another tab/);
    expect(removeTransfer('one', 'sorting', first)).toBeNull();
    localStorage.setItem(transferKey('one', 'sorting'), '{broken');
    expect(saveTransfer('one', 'sorting', null, { type: 'schedule' }, 1000).error).toBeTruthy();
    expect(localStorage.getItem(transferKey('one', 'sorting'))).toBe('{broken');
  });

  it('reports unavailable storage without claiming a save', () => {
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('blocked'); });
    expect(saveTransfer('one', 'implementation', null, { type: 'schedule' }, 1000)).toMatchObject({ progress: null, error: expect.any(String) });
  });

  it('checks every published and additional fixture against independent reference calculations', () => {
    const originalTopics = ['implementation', 'sorting', 'prefix-sums', 'binary-search', 'graphs'] as const;
    for (const topic of originalTopics) {
      expect(transferCases(topic, false)).toHaveLength(TRANSFER_TASKS[topic].examples.length);
      for (const test of transferCases(topic, true)) {
        const tokens = test.input.trim().split(/\s+/);
        const n = Number(tokens.shift());
        let answer: string;
        if (topic === 'implementation') {
          let stock = 0, rejected = 0;
          for (let i = 0; i < n; i++) {
            const op = tokens.shift(), amount = Number(tokens.shift());
            if (op === '+') stock += amount;
            else if (amount <= stock) stock -= amount;
            else rejected++;
          }
          answer = `${stock} ${rejected}`;
        } else if (topic === 'sorting') {
          const values = tokens.map(Number); expect(values).toHaveLength(n);
          let best = Infinity;
          for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) best = Math.min(best, Math.abs(values[i] - values[j]));
          answer = String(best);
        } else if (topic === 'prefix-sums') {
          const q = Number(tokens.shift());
          const values = tokens.splice(0, n).map(Number);
          const totals = [];
          for (let i = 0; i < q; i++) {
            const l = Number(tokens.shift()), r = Number(tokens.shift());
            totals.push(values.slice(l - 1, r).reduce((sum, value) => sum + value, 0));
          }
          answer = totals.join('\n');
        } else if (topic === 'binary-search') {
          const target = BigInt(tokens.shift()!);
          const periods = tokens.map(BigInt); expect(periods).toHaveLength(n);
          const time = BigInt(test.expected.trim());
          const produced = (t: bigint) => periods.reduce((sum, period) => sum + t / period, 0n);
          expect(time).toBeGreaterThan(0n);
          expect(produced(time)).toBeGreaterThanOrEqual(target);
          expect(produced(time - 1n)).toBeLessThan(target);
          answer = String(time);
        } else {
          const m = Number(tokens.shift()), start = Number(tokens.shift()) - 1;
          const distance = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j ? 0 : Infinity));
          for (let i = 0; i < m; i++) {
            const u = Number(tokens.shift()) - 1, v = Number(tokens.shift()) - 1;
            distance[u][v] = Math.min(distance[u][v], 1);
            distance[v][u] = Math.min(distance[v][u], 1);
          }
          for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
            distance[i][j] = Math.min(distance[i][j], distance[i][k] + distance[k][j]);
          answer = distance[start].map(value => Number.isFinite(value) ? value : -1).join(' ');
        }
        expect(test.expected.trim()).toBe(answer);
      }
    }
  });
});
