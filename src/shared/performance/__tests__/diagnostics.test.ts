import { describe, expect, it, vi } from 'vitest';
import { initializePerformanceDiagnostics, PERFORMANCE_CONSENT_EVENT, performanceRoute } from '../diagnostics';

const observers = vi.hoisted(() => ({
  onLCP: vi.fn((callback: (metric: { name: string; value: number }) => void) => callback({ name: 'LCP', value: 1800 })),
  onINP: vi.fn((callback: (metric: { name: string; value: number }) => void) => callback({ name: 'INP', value: 120 })),
  onCLS: vi.fn((callback: (metric: { name: string; value: number }) => void) => callback({ name: 'CLS', value: 0.05 })),
}));
vi.mock('web-vitals', () => observers);

describe('performance route labels', () => {
  it('uses coarse labels without recording handles, query strings or problem IDs', () => {
    expect(performanceRoute('/solve/1801/A')).toBe('solve');
    expect(performanceRoute('/topics/implementation/')).toBe('topics');
    expect(performanceRoute('/practice/')).toBe('practice');
    expect(performanceRoute('/unknown/private')).toBeNull();
  });

  it('fails closed when browser storage cannot be read', async () => {
    const diagnostics = await import('../diagnostics');
    const get = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    try { expect(diagnostics.performanceConsent()).toBe(false); } finally { get.mockRestore(); }
  });

  it('only sends coarse metrics after consent and stops on withdrawal', async () => {
    let consent = false;
    const get = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => consent ? 'yes' : null);
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));
    window.history.replaceState({}, '', '/solve/1801/A?handle=private');
    try {
      initializePerformanceDiagnostics();
      expect(observers.onLCP).not.toHaveBeenCalled();
      consent = true;
      window.dispatchEvent(new Event(PERFORMANCE_CONSENT_EVENT));
      await vi.waitFor(() => expect(observers.onLCP).toHaveBeenCalledOnce());
      consent = false;
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
      expect(fetch).not.toHaveBeenCalled();
      consent = true;
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
      expect(fetch).toHaveBeenCalledOnce();
      const [url, options] = vi.mocked(fetch).mock.calls[0];
      expect(url).toBe('/api/general/performance');
      expect(options?.credentials).toBe('omit');
      expect(JSON.parse(String(options?.body))).toEqual({
        route: 'solve', device: 'large', consent: true, metrics: { LCP: 1800, INP: 120, CLS: 0.05 },
      });
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      get.mockRestore();
      window.history.replaceState({}, '', '/');
    }
  });
});
