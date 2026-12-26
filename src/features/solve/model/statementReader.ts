import type { ProblemStatement } from '@/shared/types';
import { problemStatementFromHtml } from '@/features/solve/model/statementFromHtml';

const MAX_STATEMENT_LENGTH = 3_000_000;
const STATEMENT_INDEX = /^[A-Z][0-9]{0,2}$/;

async function readStatement(
  url: string,
  origin: string,
  contestId: number,
  index: string,
  readerHeaders = false,
): Promise<ProblemStatement> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      ...(readerHeaders ? { headers: { Accept: 'text/html', 'X-Respond-With': 'html' } } : {}),
      credentials: 'omit',
      mode: 'cors',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`The statement source returned HTTP ${response.status}.`);
    if (new URL(response.url).origin !== origin) throw new Error('The statement source redirected unexpectedly.');
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType && !contentType.includes('text/html') && !contentType.includes('text/plain')) {
      throw new Error('The statement source returned an unexpected format.');
    }
    const html = await response.text();
    if (html.length > MAX_STATEMENT_LENGTH) throw new Error('The public statement response is too large.');
    return problemStatementFromHtml(html, contestId, index);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function fetchProblemStatementFromReader(
  contestId: number,
  index: string,
): Promise<ProblemStatement> {
  if (!Number.isSafeInteger(contestId) || contestId <= 0 || !STATEMENT_INDEX.test(index)) {
    throw new Error('This is not a standard public Codeforces problem.');
  }

  // The public archive is CORS-enabled and can serve statements when
  // Codeforces presents a browser challenge to the server.
  try {
    return await readStatement(
      `https://codewithsathya.github.io/codeforces-problems/content/${contestId}:${index}.html`,
      'https://codewithsathya.github.io', contestId, index,
    );
  } catch {
    const problemUrl = `https://codeforces.com/problemset/problem/${contestId}/${index}`;
    return readStatement(`https://r.jina.ai/${problemUrl}`, 'https://r.jina.ai', contestId, index, true);
  }
}
