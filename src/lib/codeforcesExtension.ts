import type { SolutionLanguage } from '@/components/problems/SolutionEditor';

export interface ExtensionSubmission {
  requestId: string;
  contestId: number;
  index: string;
  language: SolutionLanguage;
  source: string;
  expectedHandle: string;
}

interface ExtensionMessage {
  source?: string;
  type?: string;
  requestId?: string;
  message?: string;
  submissionId?: number;
  html?: string;
  statementFetch?: boolean;
}

const EXTENSION_SOURCE = 'cf-tracker-companion';

function post(message: Record<string, unknown>) {
  window.postMessage({ source: 'cf-tracker-web', ...message }, window.location.origin);
}

export function probeCodeforcesExtension(): Promise<boolean> {
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    let done = false;
    const finish = (installed: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
      resolve(installed);
    };
    const receive = (event: MessageEvent<ExtensionMessage>) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data;
      if (message?.source === EXTENSION_SOURCE && message.type === 'extension-status' && message.requestId === requestId) {
        finish(message.statementFetch === true);
      }
    };
    const timeout = window.setTimeout(() => finish(false), 900);
    window.addEventListener('message', receive);
    post({ type: 'extension-probe', requestId });
  });
}

export function fetchProblemStatementFromExtension(
  contestId: number,
  index: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!Number.isSafeInteger(contestId) || contestId <= 0 || !/^[A-Z][0-9]{0,2}$/.test(index)) {
    return Promise.reject(new Error('This is not a standard public Codeforces problem.'));
  }
  if (signal?.aborted) return Promise.reject(new DOMException('The request was aborted.', 'AbortError'));

  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
      signal?.removeEventListener('abort', abort);
    };
    const finish = (error?: Error, html?: string) => {
      cleanup();
      if (error) reject(error);
      else resolve(html ?? '');
    };
    const abort = () => finish(new DOMException('The request was aborted.', 'AbortError'));
    const receive = (event: MessageEvent<ExtensionMessage>) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data;
      if (message?.source !== EXTENSION_SOURCE || message.requestId !== requestId) return;
      if (message.type === 'statement-error') {
        finish(new Error(message.message || 'The companion could not fetch the Codeforces statement.'));
      } else if (message.type === 'statement-result' && typeof message.html === 'string') {
        finish(undefined, message.html);
      }
    };
    const timeout = window.setTimeout(
      () => finish(new Error('The companion did not return the Codeforces statement in time.')),
      15_000,
    );
    window.addEventListener('message', receive);
    signal?.addEventListener('abort', abort, { once: true });
    post({ type: 'extension-fetch-statement', requestId, contestId, index });
  });
}

export function queueCodeforcesSubmission(submission: ExtensionSubmission): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
      if (error) reject(error);
      else resolve();
    };
    const receive = (event: MessageEvent<ExtensionMessage>) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data;
      if (message?.source !== EXTENSION_SOURCE || message.requestId !== submission.requestId) return;
      if (message.type === 'submission-error') finish(new Error(message.message || 'The Codeforces companion could not submit this solution.'));
      if (message.type === 'submission-queued') finish();
    };
    const timeout = window.setTimeout(() => finish(new Error('The companion extension did not respond. Check that it is enabled in Chrome or Edge.')), 10_000);
    window.addEventListener('message', receive);
    post({ type: 'extension-submit', ...submission });
  });
}

export function isCodeforcesExtensionMessage(value: unknown): value is ExtensionMessage & { source: string } {
  return Boolean(value && typeof value === 'object' && (value as ExtensionMessage).source === EXTENSION_SOURCE);
}
