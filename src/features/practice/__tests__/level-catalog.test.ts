import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { MASTERY_LEVELS, masteryBand, masteryRatingBounds } from '@/features/practice/model/mastery';
import { getLearningProblems } from '@/features/practice/model/learning';
import { getProblemDiscovery } from '@/features/practice/model/problemDiscovery';
import { fetchTopicCatalog } from '@/features/practice/model/topicCatalog';
import { cfApi } from '@/shared/api/api';
import type { CFProblem } from '@/shared/types';

afterEach(() => vi.restoreAllMocks());

describe('level-scoped catalogs', () => {
  it('matches every topic boundary and preserves discovery and daily recommendations', () => {
    for (const topic of PRACTICE_TOPICS) {
      const problems: CFProblem[] = [];
      for (let rating = topic.minimumRating; rating <= 4000; rating += 50) {
        problems.push({ contestId: 2000 + problems.length, index: 'A', name: String(rating),
          type: 'PROGRAMMING', rating, tags: [...topic.tags] });
      }
      for (const { id: level } of MASTERY_LEVELS) {
        const [low, high] = masteryRatingBounds(topic, level);
        for (const rating of [low - 1, low, low + 1, high - 1, high, high + 1].filter(Number.isFinite)) {
          if (rating < topic.minimumRating) continue;
          expect(rating >= low && rating <= high).toBe(masteryBand(topic, rating) === level);
        }
        const scoped = problems.filter(p => p.rating! >= low && p.rating! <= high);
        const local = problems.filter(p => masteryBand(topic, p.rating!) === level);
        expect(scoped).toEqual(local);
        const target = low + 50;
        expect(getLearningProblems(topic, target, scoped, [], [], [], true))
          .toEqual(getLearningProblems(topic, target, local, [], [], [], true));
        const discovery = { topic, level, target, submissions: [], queued: [], records: [] };
        expect(getProblemDiscovery({ ...discovery, problems: scoped }))
          .toEqual(getProblemDiscovery({ ...discovery, problems }));
      }
    }
  });

  it('binds every page to the same level and leaves advanced unbounded', async () => {
    const topic = PRACTICE_TOPICS.find(item => item.id === 'segment-tree')!;
    const fetch = vi.spyOn(cfApi, 'getPracticeCatalogPage')
      .mockResolvedValueOnce({ problems: [], nextOffset: 2, nextCursor: 'cursor', version: 'v1', total: 2 })
      .mockResolvedValueOnce({ problems: [], nextOffset: null, version: 'v1', total: 2 })
      .mockResolvedValueOnce({ problems: [], nextOffset: null, version: 'v2', total: 0 });
    await fetchTopicCatalog(topic, undefined, 'developing');
    await fetchTopicCatalog(topic, undefined, 'advanced');
    expect(fetch).toHaveBeenNthCalledWith(1, expect.objectContaining({ minimumRating: 1900, maximumRating: 2099 }), undefined);
    expect(fetch).toHaveBeenNthCalledWith(2, expect.objectContaining({
      minimumRating: 1900, maximumRating: 2099, cursor: 'cursor', version: 'v1',
    }), undefined);
    expect(fetch).toHaveBeenNthCalledWith(3, expect.objectContaining({ minimumRating: 2400 }), undefined);
    expect(fetch.mock.calls[2][0]).not.toHaveProperty('maximumRating');
  });
});
