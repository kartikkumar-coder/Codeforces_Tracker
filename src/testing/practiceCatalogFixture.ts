import { vi } from 'vitest';
import { cfApi } from '@/shared/api/api';

/** Adapt each suite's explicitly controlled problem fixture to the catalog API. */
export function mockPracticeCatalogFromProblems() {
  return vi.spyOn(cfApi, 'getPracticeCatalogPage').mockImplementation(async () => {
    const data = await cfApi.getProblems('practice');
    return { problems: data.problems, nextOffset: null, version: 'fixture', total: data.problems.length, stale: data.stale };
  });
}
