import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { cfApi } from '@/shared/api/api';
import { catalogConsent, setCatalogConsent } from '@/shared/performance/catalogConsent';
import { observeCatalog } from '@/shared/performance/catalogDiagnostics';

const options = { tags: ['implementation'], curated: [], excluded: [], minimumRating: 800 };
const body = JSON.stringify({ success: true, data: { problems: [], nextOffset: null, version: 'a'.repeat(64), total: 0 } });
const originalAdapter = cfApi.client.defaults.adapter;
function reply(config: InternalAxiosRequestConfig, state = 'HIT') {
  return { config, data: body, status: 200, statusText: 'OK', headers: AxiosHeaders.from({ 'x-cf-cache': state }) };
}
function samples() {
  return vi.mocked(fetch).mock.calls.filter(([url]) => url === '/api/general/performance')
    .map(([, init]) => JSON.parse(String(init?.body)));
}
beforeEach(() => {
  let stored: string | null = null;
  vi.mocked(localStorage.getItem).mockImplementation(() => stored);
  vi.mocked(localStorage.setItem).mockImplementation((_key, value) => { stored = value; });
  vi.mocked(localStorage.removeItem).mockImplementation(() => { stored = null; });
  cfApi.clearCache();
  vi.mocked(fetch).mockReset().mockResolvedValue(new Response(null, { status: 204 }));
});
afterEach(() => { cfApi.client.defaults.adapter = originalAdapter; vi.restoreAllMocks(); localStorage.clear(); });

describe('catalog diagnostics', () => {
  it('keeps collection off by default and independent from other consent', async () => {
    cfApi.client.defaults.adapter = async config => reply(config);
    expect(catalogConsent()).toBe(false);
    await cfApi.getPracticeCatalogPage(options);
    expect(samples()).toEqual([]);
  });

  it('measures decoded bytes, parsing, request time and server cache on the first page only', async () => {
    setCatalogConsent(true);
    const clock = vi.spyOn(performance, 'now').mockReturnValueOnce(10).mockReturnValueOnce(12)
      .mockReturnValueOnce(15).mockReturnValue(20);
    cfApi.client.defaults.adapter = async config => reply(config);
    await cfApi.getPracticeCatalogPage(options);
    const [sample] = samples();
    expect(sample).toMatchObject({ route: 'practice', consent: true, catalog_consent: true,
      metrics: { CATALOG_BYTES: new TextEncoder().encode(body).length, CATALOG_CACHE_HIT: 1,
        CATALOG_PARSE_MS: expect.any(Number), CATALOG_REQUEST_MS: expect.any(Number) } });
    expect(vi.mocked(fetch).mock.calls[0]?.[1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    await cfApi.getPracticeCatalogPage({ ...options, cursor: 'next' });
    expect(samples()).toHaveLength(1);
    clock.mockRestore();
  });

  it('times parsing separately from the complete request', () => {
    setCatalogConsent(true);
    vi.spyOn(performance, 'now').mockReturnValueOnce(10).mockReturnValueOnce(12)
      .mockReturnValueOnce(15).mockReturnValueOnce(20);
    const observation = observeCatalog()!;
    observation.beforeParse(body);
    observation.afterParse();
    observation.complete('HIT');
    expect(samples()[0].metrics).toMatchObject({ CATALOG_PARSE_MS: 3, CATALOG_REQUEST_MS: 10 });
  });

  it('distinguishes client cache, stale responses and failures', async () => {
    setCatalogConsent(true);
    let stale = false;
    cfApi.client.defaults.adapter = async config => {
      const response = reply(config, 'MISS');
      if (stale) response.headers.set('x-cf-stale', '1');
      return response;
    };
    await cfApi.getPracticeCatalogPage(options);
    await cfApi.getPracticeCatalogPage(options);
    stale = true;
    await cfApi.getPracticeCatalogPage({ ...options, minimumRating: 900 });
    cfApi.client.defaults.adapter = async () => { throw new Error('offline'); };
    await expect(cfApi.getPracticeCatalogPage({ ...options, minimumRating: 1000 })).rejects.toThrow();
    const records = samples();
    expect(records[0].metrics.CATALOG_CACHE_MISS).toBe(1);
    expect(records[1].metrics).toEqual({ CATALOG_CACHE_CLIENT: 1 });
    expect(records[2].metrics.CATALOG_CACHE_STALE).toBe(1);
    expect(records[3].metrics).toEqual({ CATALOG_FAILURE: 1 });
  });

  it('discards in-flight observations on withdrawal or cancellation', async () => {
    setCatalogConsent(true);
    let resolve!: (value: ReturnType<typeof reply>) => void;
    let config!: InternalAxiosRequestConfig;
    const adapter: AxiosAdapter = c => { config = c; return new Promise(done => { resolve = done; }); };
    cfApi.client.defaults.adapter = adapter;
    const pending = cfApi.getPracticeCatalogPage(options);
    await vi.waitFor(() => expect(resolve).toBeDefined());
    setCatalogConsent(false);
    setCatalogConsent(true);
    resolve(reply(config));
    await pending;
    expect(samples()).toHaveLength(0);
    const controller = new AbortController();
    const cancelled = cfApi.getPracticeCatalogPage({ ...options, minimumRating: 900 }, controller.signal);
    await vi.waitFor(() => expect(config.params?.min_rating).toBe(900));
    controller.abort();
    resolve(reply(config));
    await expect(cancelled).rejects.toThrow();
    expect(samples()).toHaveLength(0);
  });

  it('discards a cross-tab withdrawal even when consent was subsequently restored', () => {
    setCatalogConsent(true);
    const observation = observeCatalog()!;
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'cf-tracker-catalog-diagnostics-consent-v1', oldValue: 'yes', newValue: null,
    }));
    observation.complete('HIT');
    expect(samples()).toHaveLength(0);
  });

  it('counts a shared in-flight request separately from a client cache hit', async () => {
    setCatalogConsent(true);
    let resolve!: (value: ReturnType<typeof reply>) => void;
    let config!: InternalAxiosRequestConfig;
    cfApi.client.defaults.adapter = c => { config = c; return new Promise(done => { resolve = done; }); };
    const first = cfApi.getPracticeCatalogPage(options);
    const second = cfApi.getPracticeCatalogPage(options);
    await vi.waitFor(() => expect(resolve).toBeDefined());
    resolve(reply(config, 'OTHER'));
    await Promise.all([first, second]);
    expect(samples().map(sample => sample.metrics.CATALOG_CACHE_UNKNOWN || sample.metrics.CATALOG_CACHE_SHARED))
      .toEqual([1, 1]);
    expect(samples()[1].metrics).toEqual({ CATALOG_CACHE_SHARED: 1 });
  });

  it('never breaks a catalog response when telemetry delivery throws', async () => {
    setCatalogConsent(true);
    vi.mocked(fetch).mockImplementation(() => { throw new Error('blocked'); });
    cfApi.client.defaults.adapter = async config => reply(config);
    await expect(cfApi.getPracticeCatalogPage(options)).resolves.toMatchObject({ total: 0 });
  });
  it('fails closed when storage is unavailable and disposes without sending', () => {
    vi.mocked(localStorage.getItem).mockImplementation(() => { throw new Error('blocked'); });
    expect(observeCatalog()).toBeNull();
    expect(samples()).toHaveLength(0);
  });
});
