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
});
