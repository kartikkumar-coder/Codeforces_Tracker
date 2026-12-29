import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import type { PracticeTopic } from '@/features/practice/model/curriculum';
import { curatedTopicIds, excludedTopicTags } from '@/features/practice/model/topicProblems';
import type { CFProblem } from '@/shared/types';
import { masteryRatingBounds, type MasteryLevel } from '@/features/practice/model/mastery';

class CatalogChangedError extends Error {}

// A slightly larger first page avoids a second round trip for medium-sized topics.
const FIRST_PAGE_SIZE = 3000;
const NEXT_PAGE_SIZE = 5000;

/** Read one consistent catalog version. Restart once if the index changes. */
export async function fetchTopicCatalog(topic: PracticeTopic, signal?: AbortSignal, level?: MasteryLevel): Promise<{ problems: CFProblem[]; stale: boolean }> {
  const [minimumRating, maximumRating] = level ? masteryRatingBounds(topic, level) : [topic.minimumRating, Infinity];
  for (let attempt = 0; attempt < 2; attempt++) {
    const problems: CFProblem[] = [];
    const seen = new Set<string>();
    let offset = 0;
    let version: string | undefined;
    let cursor: string | undefined;
    let stale = false;
    try {
      for (let page = 0; page < 1000; page++) {
        if (signal?.aborted) throw new DOMException('Catalog request cancelled.', 'AbortError');
        const result = await cfApi.getPracticeCatalogPage({
          tags: topic.tags, curated: curatedTopicIds(topic.id), excluded: excludedTopicTags(topic.id),
          minimumRating, ...(Number.isFinite(maximumRating) ? { maximumRating } : {}), offset, limit: offset === 0 ? FIRST_PAGE_SIZE : NEXT_PAGE_SIZE, version, cursor,
        }, signal);
        if (signal?.aborted) throw new DOMException('Catalog request cancelled.', 'AbortError');
        if (!result.version || (version && result.version !== version)) throw new CatalogChangedError('Catalog version changed.');
        version = result.version;
        stale ||= !!result.stale;
        for (const problem of result.problems) {
          const key = String(problem.contestId) + '/' + problem.index;
          if (!seen.has(key)) { seen.add(key); problems.push(problem); }
        }
        if (result.nextOffset === null) return { problems, stale };
        if (!Number.isSafeInteger(result.nextOffset) || result.nextOffset <= offset) throw new Error('Invalid catalog cursor.');
        offset = result.nextOffset;
        cursor = result.nextCursor || undefined;
      }
      throw new Error('Catalog exceeded the page limit.');
    } catch (error) {
      if (attempt === 0 && !signal?.aborted && (error instanceof CatalogChangedError || (error instanceof ApiError && error.status === 409))) continue;
      throw error;
    }
  }
  throw new Error('Catalog unavailable.');
}
