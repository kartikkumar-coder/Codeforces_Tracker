import type { ProblemStatement } from '@/types';
import { problemStatementFromHtml } from '@/lib/problemStatementFromHtml';

const MAX_STATEMENT_LENGTH = 3_000_000;
const STATEMENT_INDEX = /^[A-Z][0-9]{0,2}$/;

export async function fetchProblemStatementFromReader(
  contestId: number,
  index: string,
): Promise<ProblemStatement> {
  if (!Number.isSafeInteger(contestId) || contestId <= 0 || !STATEMENT_INDEX.test(index)) {
    throw new Error('This is not a standard public Codeforces problem.');
  }

  const problemUrl = `https://codeforces.com/problemset/problem/${contestId}/${index}`;
  const readerUrl = `https://r.jina.ai/${problemUrl}`;
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 20_000);

  try {
    const response = await fetch(readerUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/html',
        'X-Respond-With': 'html',
      },
      credentials: 'omit',
      mode: 'cors',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`The statement reader returned HTTP ${response.status}.`);
    }

    const finalOrigin = new URL(response.url).origin;
    if (finalOrigin !== 'https://r.jina.ai') {
      throw new Error('The statement reader redirected to an unexpected site.');
    }

    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType && !contentType.includes('text/html') && !contentType.includes('text/plain')) {
      throw new Error('The statement reader returned an unexpected format.');
    }

    const html = await response.text();
    if (html.length > MAX_STATEMENT_LENGTH) {
      throw new Error('The public statement response is too large.');
    }

    return problemStatementFromHtml(html, contestId, index);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
