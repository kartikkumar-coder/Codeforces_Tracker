import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AxiosResponse } from 'axios';
import { cfApi } from '@/shared/api/api';

describe('cache administration transport', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends browser intent for both cache mutations', async () => {
    const post = vi.spyOn(cfApi.client, 'post')
      .mockResolvedValueOnce({ data: { data: { cleared_entries: 2 } } } as AxiosResponse)
      .mockResolvedValueOnce({ data: { data: { removed_entries: 1 } } } as AxiosResponse);

    expect(await cfApi.clearRemoteCache()).toEqual({ cleared_entries: 2 });
    expect(await cfApi.cleanupRemoteCache()).toEqual({ removed_entries: 1 });
    const config = { headers: { 'X-Requested-With': 'XMLHttpRequest' } };
    expect(post).toHaveBeenNthCalledWith(1, '/general/cache/clear', {}, config);
    expect(post).toHaveBeenNthCalledWith(2, '/general/cache/cleanup', {}, config);
  });
});
