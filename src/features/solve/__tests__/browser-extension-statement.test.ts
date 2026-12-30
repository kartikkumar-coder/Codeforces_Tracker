import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

interface ExtensionResponse {
  ok: boolean;
  error?: string;
  html?: string;
}

type ExtensionMessageHandler = (
  message: Record<string, unknown>,
  sender: { url?: string },
  sendResponse: (response: ExtensionResponse) => void,
) => boolean;

function loadStatementHandler(fetcher: typeof fetch, allowedOrigin: string) {
  let listener: ExtensionMessageHandler | undefined;
  const chrome = {
    runtime: { onMessage: { addListener: (handler: ExtensionMessageHandler) => { listener = handler; } } },
    storage: {
      local: { get: vi.fn(async () => ({ cfTrackerAllowedOrigin: allowedOrigin })) },
      session: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) },
    },
    tabs: {
      onUpdated: { addListener: vi.fn() },
      onRemoved: { addListener: vi.fn() },
      sendMessage: vi.fn(async () => {}),
      create: vi.fn(async () => ({ id: 1 })),
      remove: vi.fn(async () => {}),
    },
  };
  const source = readFileSync('browser-extension/service-worker.js', 'utf8');
  runInNewContext(source, { chrome, fetch: fetcher, URL, AbortSignal, TextDecoder });
  const activeListener = listener;
  if (!activeListener) throw new Error('The extension message listener was not registered.');
  return { listener: activeListener, chrome };
}

describe('companion public statement fetch', () => {
  it('fetches only the requested public problem from the authorized tracker origin', async () => {
    const html = '<div class="problem-statement"><div class="header"><div class="title">A. Sample</div></div></div>';
    const fetcher = vi.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      url: String(input),
      headers: { get: () => 'text/html; charset=utf-8' },
      body: new Response(html).body,
    }) as unknown as Response);
    const { listener } = loadStatementHandler(fetcher, 'https://tracker.example');
    const response = await new Promise<ExtensionResponse>((resolve) => {
      listener(
        { type: 'fetch-problem-statement', requestId: '12345678-1234-1234-1234-123456789012', contestId: 2001, index: 'A' },
        { url: 'https://tracker.example/solve/2001/A' },
        resolve,
      );
    });

    expect(response).toEqual({ ok: true, html });
    expect(fetcher).toHaveBeenCalledWith(
      'https://codeforces.com/problemset/problem/2001/A?locale=en',
      expect.objectContaining({ credentials: 'include', headers: { Accept: 'text/html' } }),
    );
  });

  it('rejects another sender origin without contacting Codeforces', async () => {
    const fetcher = vi.fn();
    const { listener } = loadStatementHandler(fetcher, 'https://tracker.example');
    const response = await new Promise<ExtensionResponse>((resolve) => {
      listener(
        { type: 'fetch-problem-statement', requestId: '12345678-1234-1234-1234-123456789012', contestId: 2001, index: 'A' },
        { url: 'https://attacker.example/page' },
        resolve,
      );
    });

    expect(response).toEqual({ ok: false, error: 'Enable the companion for this tracker site, then try again.' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('cancels an oversized statement response', async () => {
    let canceled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(3_000_001)); },
      cancel() { canceled = true; },
    });
    const fetcher = vi.fn(async (input: RequestInfo | URL) => ({
      ok: true, status: 200, url: String(input), headers: { get: () => 'text/html' }, body,
    }) as unknown as Response);
    const { listener } = loadStatementHandler(fetcher, 'https://tracker.example');
    const response = await new Promise<ExtensionResponse>(resolve => {
      listener({ type: 'fetch-problem-statement', requestId: '12345678-1234-1234-1234-123456789012', contestId: 2001, index: 'A' },
        { url: 'https://tracker.example/solve/2001/A' }, resolve);
    });
    expect(response.ok).toBe(false);
    expect(response.error).toContain('too large');
    expect(canceled).toBe(true);
  });
});
