import { afterEach, describe, expect, it, vi } from 'vitest';
import { runLocalTests } from '@/features/solve/model/solutionRunner';

const runtime = vi.hoisted(() => ({
  instances: [] as Array<{
    onmessage: ((event: { data: unknown }) => void) | null;
    onerror: ((event: { message: string }) => void) | null;
    terminate: ReturnType<typeof vi.fn>;
    postMessage: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock('@/features/solve/model/sandboxWorker', () => ({
  SandboxWorker: class {
    onmessage = null;
    onerror = null;
    terminate = vi.fn();
    postMessage = vi.fn();
    constructor() { runtime.instances.push(this as unknown as (typeof runtime.instances)[number]); }
  },
}));

const cases = [{ id: 'sample', label: 'Sample', input: '1 2', expected: '3' }];

afterEach(() => {
  runtime.instances.length = 0;
  vi.useRealTimers();
});

describe('local runner lifecycle', () => {
  it('orders results by the requested cases and rejects incomplete or repeated results', async () => {
    const twoCases = [...cases, { id: 'second', label: 'Second', input: '2', expected: '4' }];
    const resultFor = (testCase: (typeof twoCases)[number]) => ({
      type: 'case', result: { ...testCase, actual: testCase.expected, stderr: '', exitCode: 0, durationMs: 1 },
    });
    const ordered = runLocalTests('python3', 'source', twoCases, vi.fn());
    const first = runtime.instances[0]!;
    first.onmessage?.({ data: resultFor(twoCases[1]!) });
    first.onmessage?.({ data: resultFor(twoCases[0]!) });
    first.onmessage?.({ data: { type: 'complete' } });
    await expect(ordered).resolves.toMatchObject([{ id: 'sample' }, { id: 'second' }]);

    const incomplete = runLocalTests('python3', 'source', twoCases, vi.fn());
    const incompleteCheck = expect(incomplete).rejects.toThrow('did not return all');
    runtime.instances[1]!.onmessage?.({ data: { type: 'complete' } });
    await incompleteCheck;

    const duplicate = runLocalTests('python3', 'source', twoCases, vi.fn());
    const duplicateCheck = expect(duplicate).rejects.toThrow('unexpected test result');
    const third = runtime.instances[2]!;
    third.onmessage?.({ data: resultFor(twoCases[0]!) });
    third.onmessage?.({ data: resultFor(twoCases[0]!) });
    await duplicateCheck;
    await expect(runLocalTests('python3', 'source', [cases[0]!, cases[0]!], vi.fn())).rejects.toThrow('unique');
  });

  it('allows a cold download and limits execution after readiness', async () => {
    vi.useFakeTimers();
    const result = runLocalTests('java17', 'source', cases, vi.fn());
    const rejection = expect(result).rejects.toThrow('run took too long');
    const worker = runtime.instances[0]!;
    vi.advanceTimersByTime(120_000);
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.onmessage?.({ data: { type: 'ready' } });
    vi.advanceTimersByTime(90_000);
    await rejection;
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('cleans up a failed download and ignores late messages', async () => {
    vi.useFakeTimers();
    const result = runLocalTests('python3', 'source', cases, vi.fn());
    const rejection = expect(result).rejects.toThrow('download or compilation took too long');
    const worker = runtime.instances[0]!;
    vi.advanceTimersByTime(240_000);
    await rejection;
    worker.onmessage?.({ data: { type: 'ready' } });
    worker.onmessage?.({ data: { type: 'complete' } });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels during startup and permits a fresh retry', async () => {
    const controller = new AbortController();
    const first = runLocalTests('cpp17', 'source', cases, vi.fn(), controller.signal);
    const rejected = expect(first).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    expect(runtime.instances[0]!.terminate).toHaveBeenCalledOnce();
    const second = runLocalTests('cpp17', 'source', cases, vi.fn());
    const worker = runtime.instances[1]!;
    worker.onmessage?.({ data: { type: 'case', result: { ...cases[0], actual: '3', stderr: '', exitCode: 0, durationMs: 1 } } });
    worker.onmessage?.({ data: { type: 'complete' } });
    await expect(second).resolves.toMatchObject([{ verdict: 'passed' }]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
