import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import type { CFProblem, CFSubmission } from '@/shared/types';
import { fetchContestCatalog, selectContestRecommendations } from '@/features/analytics/model/contestRecommendations';
import { ContestPractice } from '@/features/analytics/components/overview/ContestPractice';

const problem = (contestId: number, rating = 1800): CFProblem => ({
  contestId, index: 'A', name: 'Problem ' + contestId, rating, type: 'PROGRAMMING', tags: ['math'],
});
const accepted = (contestId: number): CFSubmission => ({
  id: contestId, contestId, creationTimeSeconds: 100, relativeTimeSeconds: 0, problem: problem(contestId),
  author: { contestId, members: [{ handle: 'fixture' }] }, programmingLanguage: 'C++', verdict: 'OK',
  testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0,
});

afterEach(() => vi.restoreAllMocks());

describe('contest recommendations', () => {
  it('honors the target, excludes solved and queued problems, and deduplicates', () => {
    const choices = selectContestRecommendations(
      [problem(1), problem(2), problem(3), problem(3), problem(4, 1200), problem(5, 1900)],
      1800, [accepted(1), accepted(1)], new Set(['2-A']),
    );
    expect(choices.map(item => item.contestId)).toEqual([3, 5]);
  });

  it('restarts once on a version change and reports stale catalog data', async () => {
    const get = vi.spyOn(cfApi, 'getPracticeCatalogPage')
      .mockResolvedValueOnce({ problems: [problem(1)], nextOffset: 1, version: 'a', total: 2 })
      .mockRejectedValueOnce(new ApiError({ kind: 'invalid', status: 409, message: 'Changed' }))
      .mockResolvedValueOnce({ problems: [problem(2)], nextOffset: null, version: 'b', total: 1, stale: true });
    const result = await fetchContestCatalog(1800, new AbortController().signal);
    expect(result).toEqual({ problems: [problem(2)], stale: true });
    expect(get.mock.calls.map(([options]) => [options.offset, options.minimumRating, options.maximumRating, options.version]))
      .toEqual([[0, 1600, 2000, undefined], [1, 1600, 2000, 'a'], [0, 1600, 2000, undefined]]);
  });

  it('aborts the old catalog request on target changes and ignores late responses', async () => {
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([]);
    vi.spyOn(cfApi, 'getPracticeProgress').mockResolvedValue({ saved: 0, solved: 0 });
    let finishOld: ((value: { problems: CFProblem[]; nextOffset: null; version: string; total: number }) => void) | undefined;
    let oldSignal: AbortSignal | undefined;
    const get = vi.spyOn(cfApi, 'getPracticeCatalogPage').mockImplementation((options, signal) => {
      if (options.minimumRating === 1400) {
        oldSignal = signal;
        return new Promise(resolve => { finishOld = resolve; });
      }
      return Promise.resolve({ problems: [problem(2, 2000)], nextOffset: null, version: 'new', total: 1 });
    });
    const props = { accountId: 'fixture-account', handle: 'fixture', contests: [], ratingHistory: [], submissions: [] };
    const view = render(<ContestPractice {...props} selectedTarget={1600} />);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    view.rerender(<ContestPractice {...props} selectedTarget={2000} />);
    expect(oldSignal?.aborted).toBe(true);
    expect(await screen.findByRole('link', { name: /Problem 2/ })).toBeInTheDocument();
    finishOld?.({ problems: [problem(1, 1600)], nextOffset: null, version: 'old', total: 1 });
    await waitFor(() => expect(screen.queryByRole('link', { name: /Problem 1/ })).not.toBeInTheDocument());
    expect(screen.getByText(/^Rating 2000, near your 2000 target/)).toBeInTheDocument();
  });
});
