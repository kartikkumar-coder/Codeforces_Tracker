import type { SolutionLanguage } from '@/features/solve/model/solutionLanguage';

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

// Keep an uncertain submission locked when the editor is left and reopened.
// Session storage contains only a request ID, never source code.
const pendingSubmissions = new Map<string, string | null>();

function submissionKey(handle: string, contestId: number, index: string): string {
  return 'cf-tracker-pending-submission:' + JSON.stringify([handle.toLowerCase(), contestId, index]);
}

export function getPendingSubmission(handle: string, contestId: number, index: string): string | null {
  if (!handle) return null;
  const key = submissionKey(handle, contestId, index);
  if (pendingSubmissions.has(key)) return pendingSubmissions.get(key) ?? null;
  let requestId: string | null = null;
  try { requestId = window.sessionStorage.getItem(key); } catch { /* Memory still protects this tab. */ }
  pendingSubmissions.set(key, requestId);
  return requestId;
}

export function rememberPendingSubmission(handle: string, contestId: number, index: string, requestId: string): void {
  const key = submissionKey(handle, contestId, index);
  pendingSubmissions.set(key, requestId);
  try { window.sessionStorage.setItem(key, requestId); } catch { /* Memory still protects this tab. */ }
}

export function clearPendingSubmission(handle: string, contestId: number, index: string, requestId: string): void {
  if (getPendingSubmission(handle, contestId, index) !== requestId) return;
  const key = submissionKey(handle, contestId, index);
  pendingSubmissions.set(key, null);
  try { window.sessionStorage.removeItem(key); } catch { /* A stale lock is safer after reload. */ }
}

function post(message: Record<string, unknown>) {
  window.postMessage({ ...message, source: 'cf-tracker-web' }, window.location.origin);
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
): Promise<string> {
  if (!Number.isSafeInteger(contestId) || contestId <= 0 || !/^[A-Z][0-9]{0,2}$/.test(index)) {
    return Promise.reject(new Error('This is not a standard public Codeforces problem.'));
  }

  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
    const finish = (error?: Error, html?: string) => {
      cleanup();
      if (error) reject(error);
      else resolve(html ?? '');
    };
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
    const timeout = window.setTimeout(() => finish(new Error('The companion did not acknowledge the submission. Open its popup on this tracker site, enable access, reload the extension and tracker tab, then try again.')), 10_000);
    window.addEventListener('message', receive);
    const { source: sourceCode, ...request } = submission;
    post({ type: 'extension-submit', ...request, sourceCode });
  });
}

export function isCodeforcesExtensionMessage(value: unknown): value is ExtensionMessage & { source: string } {
  return Boolean(value && typeof value === 'object' && (value as ExtensionMessage).source === EXTENSION_SOURCE);
}
