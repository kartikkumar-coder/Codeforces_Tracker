import { describe, expect, it } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import type { CFSubmission } from '@/shared/types';
import { submissionProblemKey } from '@/shared/lib/problemIdentity';
import { calculateProblemStats, getTagStats, getTagStrength } from '@/features/analytics/model/stats';
import { useProblemsExplorer } from '@/features/problems/components/useProblemsExplorer';
import { ProblemsCards } from '@/features/problems/components/ProblemsCards';

function submission(id: number, problem: Partial<CFSubmission['problem']>, verdict = 'OK', contestId?: number): CFSubmission {
  return {
    id, ...(contestId === undefined ? {} : { contestId }),
    creationTimeSeconds: 1_700_000_000 + id, relativeTimeSeconds: 0,
    problem: { index: 'A', name: 'Example', type: 'PROGRAMMING', tags: ['math'], ...problem },
    author: { contestId: contestId ?? 0, members: [{ handle: 'fixture' }] },
    programmingLanguage: 'C++', verdict, testset: 'TESTS', passedTestCount: 0,
    timeConsumedMillis: 0, memoryConsumedBytes: 0,
  };
}

describe('problem identity across analytics and explorer', () => {
  it('separates named sets, falls back to the submission contest, and excludes unknown identities', () => {
    const entries = [
      submission(1, { problemsetName: 'First' }),
      submission(2, { problemsetName: 'Second' }),
      submission(3, {}, 'WRONG_ANSWER', 123),
      submission(4, { contestId: 123 }),
      submission(5, {}),
    ];
    expect(entries.map(submissionProblemKey)).toEqual(['set:First:A', 'set:Second:A', '123-A', '123-A', null]);
    const stats = calculateProblemStats(entries);
    expect([stats.attemptedCount, stats.solvedCount]).toEqual([3, 3]);
    expect(getTagStrength(entries)[0]).toMatchObject({ attempted: 3, solved: 3, solveRate: 100 });
    expect(getTagStats(entries)[0]).toMatchObject({ attempted: 3, solved: 3, solveRate: 100 });
    const { result } = renderHook(() => useProblemsExplorer(entries, stats));
    expect(result.current.totalProblems).toBe(3);
    expect(result.current.unidentifiedSubmissions).toBe(1);
    expect(result.current.rows).toHaveLength(3);
  });

  it('preserves ever-solved status when a newer submission failed, regardless of input order', () => {
    const entries = [submission(1, { contestId: 123 }), submission(2, { contestId: 123 }, 'WRONG_ANSWER')];
    const { result } = renderHook(() => useProblemsExplorer(entries, calculateProblemStats(entries)));
    const row = result.current.rows[0]!;
    expect(row).toMatchObject({ accepted: 1, total: 2, acRate: 50, latestVerdict: 'WRONG_ANSWER' });
    render(<ProblemsCards rows={[row]} limit={30} onShowMore={() => undefined} />);
    expect(screen.getByText('Solved')).toBeInTheDocument();
    expect(screen.getByText('Latest WRONG ANSWER')).toBeInTheDocument();
  });
});
