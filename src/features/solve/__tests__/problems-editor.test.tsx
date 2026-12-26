import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@/testing/setup';
import { Problems } from '@/features/problems/Problems';
import type { CFProblemStats, CFSubmission } from '@/shared/types';

vi.mock('@/features/problems/components/ProblemsShortcuts', () => ({ ProblemsShortcuts: () => null }));

const stats: CFProblemStats = {
  solvedCount: 1,
  attemptedCount: 1,
  ratingDistribution: { 1200: 1 },
  tagDistribution: { implementation: 1 },
  languageDistribution: { 'GNU C++17': 1 },
  verdictDistribution: { OK: 1 },
  heatmapData: {},
  streakData: { currentStreak: 1, maxStreak: 1, lastSubmissionDate: '2026-01-01' },
};

const submissions: CFSubmission[] = [{
  id: 1,
  contestId: 1801,
  creationTimeSeconds: 1_767_225_600,
  relativeTimeSeconds: 0,
  problem: { contestId: 1801, index: 'A', name: 'First Problem', type: 'PROGRAMMING', rating: 1200, tags: ['implementation'] },
  author: { contestId: 1801, members: [{ handle: 'tourist' }] },
  programmingLanguage: 'GNU C++17',
  verdict: 'OK',
  testset: 'TESTSET',
  passedTestCount: 1,
  timeConsumedMillis: 10,
  memoryConsumedBytes: 1024,
}];

afterEach(() => vi.restoreAllMocks());

describe('Problems in-site solver entry', () => {
  it('opens the selected problem in the statement and editor route', () => {
    const onSolve = vi.fn();
    window.addEventListener('cf-tracker:solve', onSolve);

    renderWithProviders(<Problems submissions={submissions} stats={stats} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open statement and editor' }));

    expect(onSolve).toHaveBeenCalledOnce();
    expect((onSolve.mock.calls[0][0] as CustomEvent).detail).toEqual({ contestId: 1801, index: 'A' });
    window.removeEventListener('cf-tracker:solve', onSolve);
  });
});
