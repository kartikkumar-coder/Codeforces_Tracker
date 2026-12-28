import type { SolutionLanguage } from '@/features/solve/model/solutionLanguage';
import { SandboxWorker } from '@/features/solve/model/sandboxWorker';

export interface LocalTestCase {
  id: string;
  label: string;
  input: string;
  expected: string;
  comparison?: 'tokens' | 'exact';
}

export interface LocalTestResult extends LocalTestCase {
  actual: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  verdict: 'passed' | 'failed' | 'error' | 'ran';
}

interface WorkerRunMessage {
  type: 'status' | 'ready' | 'case' | 'complete' | 'error';
  message?: string;
  result?: Omit<LocalTestResult, 'label' | 'verdict'>;
}

export function compareProgramOutput(actual: string, expected: string, comparison: 'tokens' | 'exact' = 'tokens'): boolean {
  if (comparison === 'exact') return actual.replace(/\r\n/g, '\n') === expected.replace(/\r\n/g, '\n');
  const normalize = (value: string) => value.trim().split(/\s+/).filter(Boolean).join(' ');
  return normalize(actual) === normalize(expected);
}

/** Explain the same whitespace-insensitive comparison used by the local runner. */
export function describeTestResult(result: LocalTestResult): string {
  if (result.verdict === 'error') return 'The program exited with an error. Check standard error and the input format.';
  if (result.verdict === 'ran') return 'Output captured without an expected answer. Add one to check the result.';
  if (result.verdict === 'passed') return result.comparison === 'exact'
    ? 'Output matches exactly, with line endings normalized.' : 'Output matches the expected tokens.';
  if (result.comparison === 'exact') {
    const actual = result.actual.replace(/\r\n/g, '\n');
    const expected = result.expected.replace(/\r\n/g, '\n');
    let index = 0;
    while (index < actual.length && index < expected.length && actual[index] === expected[index]) index++;
    const excerpt = (value: string) => JSON.stringify(value.slice(Math.max(0, index - 12), index + 24));
    return 'Exact output differs at character ' + (index + 1) + '. Expected ' + excerpt(expected) + ', received ' + excerpt(actual) + '.';
  }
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
  if (new Set(cases.map(testCase => testCase.id)).size !== cases.length) {
    return Promise.reject(new Error('Test identifiers must be unique. Remove and recreate the duplicate test.'));
  }

  return new Promise((resolve, reject) => {
    const worker = new SandboxWorker(language === 'java17' ? '/java-runner.worker.js' : '/solution-runner.worker.js');
    const results = new Map<string, LocalTestResult>();
    const runId = crypto.randomUUID();
    let timeout = window.setTimeout(() => finish(new Error('Runtime download or compilation took too long. Check your connection and retry.')), 240_000);
    let finished = false;

    const cleanup = () => {
      window.clearTimeout(timeout);
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (error) reject(error);
      else if (results.size !== cases.length) reject(new Error('The browser runtime did not return all test results. Retry the run.'));
      else resolve(cases.map(testCase => results.get(testCase.id)!));
    };
    const abort = () => finish(new DOMException('Run cancelled.', 'AbortError'));

    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort, { once: true });

    worker.onmessage = event => {
      if (finished) return;
      const message = event.data as WorkerRunMessage;
      if (!message || typeof message !== 'object') return;
      if (message.type === 'status' && message.message) onProgress(message.message);
      if (message.type === 'ready') {
        window.clearTimeout(timeout);
        timeout = window.setTimeout(() => finish(new Error('The run took too long. Stop it and try a smaller test.')), 90_000);
      }
      if (message.type === 'error') finish(new Error(message.message || 'The browser runtime could not run this solution.'));
      if (message.type === 'case' && message.result) {
        const caseInfo = cases.find((testCase) => testCase.id === message.result?.id);
        if (!caseInfo || results.has(caseInfo.id)) {
          finish(new Error('The browser runtime returned an unexpected test result. Retry the run.'));
          return;
        }
        const hasRuntimeError = message.result.exitCode !== 0;
        const expectedOutputProvided = caseInfo.expected.trim().length > 0;
        const verdict = hasRuntimeError
          ? 'error'
          : !expectedOutputProvided ? 'ran'
            : compareProgramOutput(message.result.actual, caseInfo.expected, caseInfo.comparison) ? 'passed' : 'failed';
        results.set(caseInfo.id, { ...message.result, ...caseInfo, verdict });
      }
      if (message.type === 'complete') finish();
    };
    worker.onerror = event => finish(new Error(event.message || 'The browser runtime failed.'));
    worker.postMessage({ type: 'run', runId, language, source, cases });
  });
}
