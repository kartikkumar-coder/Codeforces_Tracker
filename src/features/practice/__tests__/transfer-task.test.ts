import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceTransfer, parseTransfer, readTransfer, removeTransfer, saveTransfer, TRANSFER_DELAY,
  TRANSFER_TASKS, TRANSFER_TOPICS, transferCases, transferKey } from '@/features/practice/model/transferTask';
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
    for (const topic of TRANSFER_TOPICS) {
      expect(transferCases(topic, false)).toHaveLength(TRANSFER_TASKS[topic].examples.length);
      for (const test of transferCases(topic, true)) {
        const tokens = test.input.trim().split(/\s+/); const n = Number(tokens.shift());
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
        } else {
          const values = tokens.map(Number); expect(values).toHaveLength(n);
          let best = Infinity;
          for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) best = Math.min(best, Math.abs(values[i] - values[j]));
          answer = String(best);
        }
        expect(test.expected.trim()).toBe(answer);
      }
    }
  });
});
