import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBoundedStatement } from '../model/boundedStatementResponse';
import { fetchProblemStatementFromReader } from '../model/statementReader';

afterEach(() => vi.unstubAllGlobals());

describe('bounded statement response', () => {
  it('decodes UTF-8 split across chunks', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([0xc3]));
        controller.enqueue(new Uint8Array([0xa9]));
        controller.close();
      },
    });
    expect(await readBoundedStatement(new Response(body))).toBe('é');
    expect(body.locked).toBe(false);
  });

  it('cancels oversized streams before reading the remainder', async () => {
    let canceled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(3_000_001)); },
      cancel() { canceled = true; },
    });
    await expect(readBoundedStatement(new Response(body))).rejects.toThrow('too large');
    expect(canceled).toBe(true);
    expect(body.locked).toBe(false);
  });

  it('tries the next reader after an oversized archive response', async () => {
    let canceled = false;
    const oversized = new Response(new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(3_000_001)); },
      cancel() { canceled = true; },
    }), { headers: { 'content-type': 'text/html' } });
    Object.defineProperty(oversized, 'url', { value: 'https://codewithsathya.github.io/example' });
    const fallback = new Response('<div class="problem-statement"><p>Readable</p></div>',
      { headers: { 'content-type': 'text/html' } });
    Object.defineProperty(fallback, 'url', { value: 'https://r.jina.ai/example' });
    const fetcher = vi.fn().mockResolvedValueOnce(oversized).mockResolvedValueOnce(fallback);
    vi.stubGlobal('fetch', fetcher);
    const result = await fetchProblemStatementFromReader(2001, 'A');
    expect(result.statement_html).toContain('Readable');
    expect(canceled).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
