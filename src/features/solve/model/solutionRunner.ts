import type { SolutionLanguage } from '@/features/solve/model/solutionLanguage';

export interface LocalTestCase {
  id: string;
  label: string;
  input: string;
  expected: string;
}

export interface LocalTestResult extends LocalTestCase {
  actual: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  verdict: 'passed' | 'failed' | 'error' | 'ran';
}

interface WorkerRunMessage {
  type: 'status' | 'case' | 'complete' | 'error';
  message?: string;
  result?: Omit<LocalTestResult, 'label' | 'verdict'>;
}

export function compareProgramOutput(actual: string, expected: string): boolean {
  const normalize = (value: string) => value.trim().split(/\s+/).filter(Boolean).join(' ');
  return normalize(actual) === normalize(expected);
}

/** Explain the same whitespace-insensitive comparison used by the local runner. */
export function describeTestResult(result: LocalTestResult): string {
  if (result.verdict === 'error') return 'The program exited with an error. Check standard error and the input format.';
  if (result.verdict === 'ran') return 'Output captured without an expected answer. Add one to check the result.';
  if (result.verdict === 'passed') return 'Output matches the expected tokens.';
  const tokens = (value: string) => value.trim().split(/\s+/).filter(Boolean);
  const actual = tokens(result.actual);
  const expected = tokens(result.expected);
  let index = 0;
  while (index < actual.length && index < expected.length && actual[index] === expected[index]) index++;
  const excerpt = (value: string | undefined) => value === undefined ? '(end of output)' : JSON.stringify(value.slice(0, 80));
  return `First differing token ${index + 1} · expected ${excerpt(expected[index])}, received ${excerpt(actual[index])}.`;
}

export function runLocalTests(
  language: SolutionLanguage,
  source: string,
  cases: readonly LocalTestCase[],
  onProgress: (message: string) => void,
  signal?: AbortSignal,
): Promise<LocalTestResult[]> {
  if (!cases.length) return Promise.reject(new Error('Add a sample or custom test before running.'));

  return new Promise((resolve, reject) => {
    const worker = language === 'java17'
      ? new Worker('/java-runner.worker.js')
      : new Worker(new URL('../workers/solutionRunner.worker.ts', import.meta.url), { type: 'module' });
    const results: LocalTestResult[] = [];
    const runId = crypto.randomUUID();
    const timeout = window.setTimeout(() => finish(new Error('The run took too long. Stop it and try a smaller test.')), 90_000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) reject(error);
      else resolve(results);
    };
    const abort = () => finish(new DOMException('Run cancelled.', 'AbortError'));

    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort, { once: true });

    worker.addEventListener('message', (event: MessageEvent<WorkerRunMessage>) => {
      const message = event.data;
      if (message.type === 'status' && message.message) onProgress(message.message);
      if (message.type === 'error') finish(new Error(message.message || 'The browser runtime could not run this solution.'));
      if (message.type === 'case' && message.result) {
        const caseInfo = cases.find((testCase) => testCase.id === message.result?.id);
        if (!caseInfo) return;
        const hasRuntimeError = message.result.exitCode !== 0;
        const expectedOutputProvided = caseInfo.expected.trim().length > 0;
        const verdict = hasRuntimeError
          ? 'error'
          : !expectedOutputProvided ? 'ran'
            : compareProgramOutput(message.result.actual, caseInfo.expected) ? 'passed' : 'failed';
        results.push({ ...message.result, input: caseInfo.input, expected: caseInfo.expected, label: caseInfo.label, verdict });
      }
      if (message.type === 'complete') finish();
    });
    worker.addEventListener('error', (event) => finish(new Error(event.message || 'The browser runtime failed.')));
    worker.postMessage({ type: 'run', runId, language, source, cases });
  });
}
