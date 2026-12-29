import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cfApi } from '@/shared/api/api';
import { createAxiosMock } from '@/testing/mocks/axiosMock';

const axiosMocks = vi.hoisted(() => ({ current: null as ReturnType<typeof createAxiosMock> | null }));

vi.mock('axios', async () => {
  const { createAxiosMock: create } = await import('@/testing/mocks/axiosMock');
  const mock = create();
  axiosMocks.current = mock;
  return { default: mock.axios };
});

function mock() {
  const current = axiosMocks.current;
  if (!current) throw new Error('The axios mock was not installed');
  return current;
}

beforeEach(() => {
  mock().state.reset();
  mock().state.handle = () => ({ status: 200, data: { success: true, data: [] } });
  cfApi.clearProfileFreshness('tourist');
});

describe('profile freshness tracking', () => {
  it('normalizes an unrated profile when Codeforces omits all rating fields', async () => {
    mock().state.handle = () => ({
      status: 200,
      data: { success: true, data: { handle: 'unrated', contribution: 0,
        last_online_time_seconds: 1, registration_time_seconds: 1, friend_of_count: 0, avatar: '' } },
    });

    await expect(cfApi.getUserInfo('unrated')).resolves.toMatchObject({
      handle: 'unrated', rank: 'unrated', rating: 0, maxRank: 'unrated', maxRating: 0,
    });
  });

  it('clears each stale resource only when that resource receives fresh data', async () => {
    const freshness = ['1', '1', undefined, undefined];
    mock().state.handle = () => {
      const staleHeader = freshness.shift();
      return {
        status: 200,
        data: { success: true, data: [] },
        headers: staleHeader ? { 'x-cf-stale': staleHeader } : {},
      };
    };

    await cfApi.getUserSubmissions('tourist');
    await cfApi.getUserRatingHistory('tourist');
    expect(cfApi.hasStaleProfileData('TOURIST')).toBe(true);

    await cfApi.getUserSubmissions('tourist', 1000, 1, true);
    expect(cfApi.hasStaleProfileData('tourist')).toBe(true);

    await cfApi.getUserRatingHistory('tourist');
    expect(cfApi.hasStaleProfileData('tourist')).toBe(false);
  });

  it('tracks the earliest reported deadline and ignores invalid headers', async () => {
    const deadlines = ['1700000000250', '1690000000000', 'not-a-date', undefined];
    mock().state.handle = () => {
      const deadline = deadlines.shift();
      return { status: 200, data: { success: true, data: [] }, headers: {
        'x-cf-stale': '1', ...(deadline ? { 'x-cf-cache-expired-at': deadline } : {}),
      } };
    };
    await cfApi.getUserSubmissions('tourist');
    await cfApi.getUserRatingHistory('tourist');
    expect(cfApi.getStaleProfileExpiredAt('TOURIST')).toBe(1690000000000);
    await cfApi.getUserRatingHistory('tourist');
    expect(cfApi.getStaleProfileExpiredAt('tourist')).toBe(1700000000250);
    await cfApi.getUserSubmissions('tourist');
    expect(cfApi.getStaleProfileExpiredAt('tourist')).toBeNull();
    expect(cfApi.hasStaleProfileData('tourist')).toBe(true);
  });

  it('keeps older-page freshness separate from the first page', async () => {
    let stale = true;
    mock().state.handle = () => ({ status: 200, data: { success: true, data: [] },
      headers: stale ? { 'x-cf-stale': '1', 'x-cf-cache-expired-at': '1700000000250' } : {} });
    await cfApi.getUserSubmissions('tourist', 1000, 10001);
    stale = false;
    await cfApi.getUserSubmissions('tourist');
    expect(cfApi.hasStaleProfileData('tourist')).toBe(true);
    expect(cfApi.getStaleProfileExpiredAt('tourist')).toBe(1700000000250);
    await cfApi.getUserSubmissions('tourist', 1000, 10001);
    expect(cfApi.hasStaleProfileData('tourist')).toBe(false);
    stale = true;
    await cfApi.getUserSubmissions('tourist', 1000, 11001);
    cfApi.clearOlderSubmissionFreshness('tourist');
    expect(cfApi.hasStaleProfileData('tourist')).toBe(false);
  });
});
