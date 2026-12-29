import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTopicCatalog } from '@/features/practice/model/topicCatalog';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import type { CFProblem } from '@/shared/types';

const topic = PRACTICE_TOPICS.find(item => item.id === 'graphs')!;
const problem = (index: string): CFProblem => ({ contestId: 2001, index, name: index, type: 'PROGRAMMING', rating: 1400, tags: ['graphs'] });
const page = (indices: string[], nextOffset: number | null, version = 'v1') => ({
  problems: indices.map(problem), nextOffset, version, total: 3,
});
afterEach(() => vi.restoreAllMocks());

describe('topic catalog', () => {
  it('passes exact topic filters, follows the version and deduplicates identities', async () => {
    const fetch = vi.spyOn(cfApi, 'getPracticeCatalogPage')
      .mockResolvedValueOnce(page(['A', 'B'], 2))
      .mockResolvedValueOnce(page(['B', 'C'], null));
    const controller = new AbortController();
    const result = await fetchTopicCatalog(topic, controller.signal);
    expect(result.problems.map(item => item.index)).toEqual(['A', 'B', 'C']);
    expect(fetch).toHaveBeenNthCalledWith(1, expect.objectContaining({ tags: topic.tags, minimumRating: topic.minimumRating,
      excluded: ['trees', 'shortest paths', 'dsu', 'flows', '2-sat'], offset: 0, limit: 3000 }), controller.signal);
    expect(fetch).toHaveBeenNthCalledWith(2, expect.objectContaining({ offset: 2, limit: 5000, version: 'v1' }), controller.signal);
  });

  it('uses the opaque cursor when the server supplies one', async () => {
    const fetch = vi.spyOn(cfApi, 'getPracticeCatalogPage')
      .mockResolvedValueOnce({ ...page(['A'], 1), nextCursor: 'opaque-cursor' })
      .mockResolvedValueOnce({ ...page(['B'], null), nextCursor: null });
    expect((await fetchTopicCatalog(topic)).problems.map(item => item.index)).toEqual(['A', 'B']);
    expect(fetch).toHaveBeenNthCalledWith(2, expect.objectContaining({
      cursor: 'opaque-cursor', offset: 1, version: 'v1',
    }), undefined);
  });

  it('restarts once on an index change and never combines versions', async () => {
    const fetch = vi.spyOn(cfApi, 'getPracticeCatalogPage')
      .mockResolvedValueOnce(page(['A'], 1))
      .mockRejectedValueOnce(new ApiError({ kind: 'server', status: 409, message: 'Changed' }))
      .mockResolvedValueOnce(page(['C'], null, 'v2'));
    expect((await fetchTopicCatalog(topic)).problems.map(item => item.index)).toEqual(['C']);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0, version: undefined }), undefined);
  });

  it('rejects a non-advancing cursor and respects cancellation', async () => {
    const fetch = vi.spyOn(cfApi, 'getPracticeCatalogPage').mockResolvedValue(page(['A'], 0));
    await expect(fetchTopicCatalog(topic)).rejects.toThrow('Invalid catalog cursor');
    const controller = new AbortController();
    controller.abort();
    await expect(fetchTopicCatalog(topic, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
