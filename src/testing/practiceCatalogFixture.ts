import { vi } from 'vitest';
import { cfApi } from '@/shared/api/api';

/** Adapt each suite's explicitly controlled problem fixture to the catalog API. */
export function mockPracticeCatalogFromProblems() {
  return vi.spyOn(cfApi, 'getPracticeCatalogPage').mockImplementation(async options => {
    const data = await cfApi.getProblems('practice');
    const problems = data.problems.filter(p => typeof p.rating === 'number' && p.rating >= options.minimumRating
      && (options.maximumRating === undefined || p.rating <= options.maximumRating));
    return { problems, nextOffset: null, version: 'fixture', total: problems.length, stale: data.stale };
  });
}
