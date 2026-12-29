import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import { createAxiosMock, type MockResponse } from '@/testing/mocks/axiosMock';

const mocks = vi.hoisted(() => ({ current: null as ReturnType<typeof createAxiosMock> | null }));
vi.mock('axios', async () => {
  const { createAxiosMock: create } = await import('@/testing/mocks/axiosMock');
  mocks.current = create();
  return { default: mocks.current.axios };
});
function mock() {
  if (!mocks.current) throw new Error('Missing Axios mock');
  return mocks.current.state;
}
function deferred() {
  let resolve!: (value: MockResponse) => void;
  const promise = new Promise<MockResponse>(done => { resolve = done; });
  return { promise, resolve };
}
const pool = { problems: [{ contestId: 1, index: 'A', name: 'Fixture' }], problemStatistics: [] };
const response = (stale = false): MockResponse => ({ status: 200, data: { success: true, data: pool },
  headers: stale ? { 'x-cf-stale': '1' } : {} });

beforeEach(() => { mock().reset(); cfApi.clearCache(); });

describe('upstream freshness', () => {
  it('sends optional catalog bounds and preserves stale status', async () => {
    mock().handle = () => ({ status: 200, headers: { 'x-cf-stale': '1' },
      data: { success: true, data: { problems: [], nextOffset: null, version: 'a'.repeat(64), total: 0 } } });
    const result = await cfApi.getPracticeCatalogPage({
      tags: ['graphs'], curated: [], excluded: [], minimumRating: 1600, maximumRating: 2000,
    });
    expect(result.stale).toBe(true);
    expect(mock().requests[0]?.config.params).toMatchObject({ min_rating: 1600, max_rating: 2000, tags: 'graphs' });
    await cfApi.getPracticeCatalogPage({ tags: ['graphs'], curated: [], excluded: [], minimumRating: 800 });
    expect(mock().requests[1]?.config.params).not.toHaveProperty('max_rating');
    await cfApi.getPracticeCatalogPage({
      tags: ['graphs'], curated: [], excluded: [], minimumRating: 800,
      cursor: 'opaque-cursor', offset: 2, version: 'old-version',
    });
    const params = mock().requests[2]?.config.params;
    expect(params).toMatchObject({ cursor: 'opaque-cursor' });
    expect(params).not.toHaveProperty('offset');
    expect(params).not.toHaveProperty('version');
  });

  it('preserves the contest catalog freshness flag independently of its rows', async () => {
    mock().handle = () => ({ status: 200, headers: { 'x-cf-stale': '1' },
      data: { success: true, data: [{ id: 1, name: 'Fixture', phase: 'BEFORE' }] } });
    const catalog = await cfApi.getContestCatalog();
    expect(catalog).toMatchObject({ stale: true, contests: [{ id: 1, name: 'Fixture' }] });
    mock().handle = () => ({ status: 200, headers: {}, data: { success: true, data: [] } });
    expect(await cfApi.getContestCatalog()).toEqual({ contests: [], stale: false });
  });

  it('returns the payload to every concurrent caller', async () => {
    const pending = deferred();
    mock().handle = () => pending.promise;
    const first = cfApi.getProblems();
    const second = cfApi.getProblems();
    pending.resolve(response());
    expect(await Promise.all([first, second])).toEqual([pool, pool]);
    expect(mock().requests).toHaveLength(1);
  });

  it('exposes stale problemsets and allows an immediate retry to reach the backend', async () => {
    let calls = 0;
    mock().handle = () => response(calls++ === 0);
    expect(await cfApi.getProblems()).toMatchObject({ ...pool, stale: true });
    expect(await cfApi.getProblems()).toEqual(pool);
    expect(mock().requests).toHaveLength(2);
  });

  it('requests and caches the compact Practice view separately from the full problemset', async () => {
    const compact = { problems: pool.problems };
    mock().handle = request => ({ status: 200, headers: {},
      data: { success: true, data: request.config.params?.view === 'practice' ? compact : pool } });
    expect(await cfApi.getProblems('practice')).toEqual(compact);
    expect(await cfApi.getProblems()).toEqual(pool);
    expect(await cfApi.getProblems('practice')).toEqual(compact);
    expect(mock().requests).toHaveLength(2);
    expect(mock().requests[0]?.config.params).toEqual({ view: 'practice' });
    expect(mock().requests[1]?.config.params).toEqual({});
  });

  it('keeps a stale compact response retryable', async () => {
    const compact = { problems: pool.problems };
    let calls = 0;
    mock().handle = () => ({ status: 200, headers: calls++ === 0 ? { 'x-cf-stale': '1' } : {},
      data: { success: true, data: compact } });
    expect(await cfApi.getProblems('practice')).toEqual({ ...compact, stale: true });
    expect(await cfApi.getProblems('practice')).toEqual(compact);
    expect(mock().requests).toHaveLength(2);
  });

  it('does not repopulate the cache with an invalidated in-flight response', async () => {
    const pending = deferred();
    let calls = 0;
    mock().handle = () => calls++ === 0 ? pending.promise : response();
    const first = cfApi.getProblems();
    cfApi.clearCache();
    const second = cfApi.getProblems();
    pending.resolve({ ...response(), data: { success: true, data: { problems: [], problemStatistics: [] } } });
    await Promise.all([first, second]);
    expect(await cfApi.getProblems()).toEqual(pool);
    expect(mock().requests).toHaveLength(2);
  });

  it('shares normalized failures and permits a subsequent retry', async () => {
    const pending = deferred();
    let calls = 0;
    mock().handle = () => calls++ === 0 ? pending.promise : response();
    const first = cfApi.getProblems();
    const second = cfApi.getProblems();
    pending.resolve({ status: 200, data: { success: false, error: 'Fixture failure' } });
    const results = await Promise.allSettled([first, second]);
    for (const result of results) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') expect(result.reason).toBeInstanceOf(ApiError);
    }
    expect(await cfApi.getProblems()).toEqual(pool);
    expect(mock().requests).toHaveLength(2);
  });

  it('keeps independently cancellable callers separate', async () => {
    const pending = deferred();
    let calls = 0;
    mock().handle = () => calls++ === 0 ? pending.promise : response();
    const signal = new AbortController();
    const first = cfApi.getProblemStatement(1, 'A', signal.signal);
    const second = cfApi.getProblemStatement(1, 'A');
    await second;
    pending.resolve(response(true));
    await first;
    expect(mock().requests).toHaveLength(2);
    await cfApi.getProblemStatement(1, 'A');
    expect(mock().requests).toHaveLength(2);
    signal.abort();
    await expect(cfApi.getProblemStatement(1, 'A', signal.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
