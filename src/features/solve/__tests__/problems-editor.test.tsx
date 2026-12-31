import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@/testing/setup';
import { Problems } from '@/features/problems/Problems';
import type { CFProblemStats, CFSubmission } from '@/shared/types';
import { problemsReturnState, solveHistoryState } from '@/app/navigation';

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

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('Problems in-site solver entry', () => {
  it('restores expanded cards after Solve and resets them when filters change', () => {
    window.history.replaceState({ page: 'problems' }, '', '/problems');
    const entries = Array.from({ length: 65 }, (_, i) => ({ ...submissions[0]!, id: i + 1,
      contestId: 2000 + i, problem: { ...submissions[0]!.problem, contestId: 2000 + i, name: `Card ${i + 1}` } }));
    const onSolve = vi.fn();
    window.addEventListener('cf-tracker:solve', onSolve);
    try {
      const view = renderWithProviders(<Problems submissions={entries} stats={stats} />);
      fireEvent.click(screen.getByRole('button', { name: 'Card view' }));
      fireEvent.click(screen.getByRole('button', { name: 'Show more problems' }));
      fireEvent.click(screen.getByRole('button', { name: 'Show more problems' }));
      fireEvent.click(screen.getByRole('link', { name: 'Card 65' }));
      const target = (onSolve.mock.calls[0][0] as CustomEvent).detail;
      const solverState = solveHistoryState(target, '/problems', '', window.history.state);
      view.unmount();
      window.history.replaceState(problemsReturnState(target, solverState), '', '/problems');
      renderWithProviders(<Problems submissions={entries} stats={stats} />);
      expect(screen.getByRole('link', { name: 'Card 65' })).toBeInTheDocument();
      expect(screen.getByLabelText('Problem', { exact: true })).toHaveValue('2064-A');
      fireEvent.change(screen.getByPlaceholderText('Name, ID, or tag'), { target: { value: 'Card' } });
      expect(screen.queryByRole('link', { name: 'Card 65' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Show more problems' })).toBeInTheDocument();
    } finally {
      window.removeEventListener('cf-tracker:solve', onSolve);
    }
  });

  it('opens the selected problem in the statement and editor route', () => {
    const onSolve = vi.fn();
    window.addEventListener('cf-tracker:solve', onSolve);

    renderWithProviders(<Problems submissions={submissions} stats={stats} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open statement and editor' }));

    expect(onSolve).toHaveBeenCalledOnce();
    expect((onSolve.mock.calls[0][0] as CustomEvent).detail).toEqual({ contestId: 1801, index: 'A', returnTo: 'problems' });
    window.removeEventListener('cf-tracker:solve', onSolve);
  });

  it('restores filters, view, selection and the distinction between solved and latest verdict', () => {
    window.history.replaceState({ page: 'problems' }, '', '/problems');
    const entries = [submissions[0]!,
      { ...submissions[0]!, id: 2, verdict: 'WRONG_ANSWER' },
      { ...submissions[0]!, id: 3, problem: { ...submissions[0]!.problem, contestId: 1802, name: 'Second problem' }, contestId: 1802, verdict: 'WRONG_ANSWER' }];
    const view = renderWithProviders(<Problems submissions={entries} stats={stats} />);
    fireEvent.change(screen.getByLabelText('Filter by solved status'), { target: { value: 'solved' } });
    fireEvent.change(screen.getByLabelText('Filter by latest verdict'), { target: { value: 'WRONG_ANSWER' } });
    fireEvent.click(screen.getByRole('button', { name: 'Card view' }));
    expect(screen.getByText('Latest WRONG ANSWER')).toBeInTheDocument();
    expect(screen.queryByText('Second problem')).not.toBeInTheDocument();
    const source = window.history.state;
    const target = { contestId: 1801, index: 'A', returnTo: 'problems' as const };
    const solverState = solveHistoryState(target, '/problems', '', source);
    view.unmount();
    window.history.replaceState(problemsReturnState(target, solverState), '', '/problems');
    renderWithProviders(<Problems submissions={entries} stats={stats} />);
    expect(screen.getByLabelText('Filter by solved status')).toHaveValue('solved');
    expect(screen.getByLabelText('Filter by latest verdict')).toHaveValue('WRONG_ANSWER');
    expect(screen.getByRole('button', { name: 'Card view' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Problem', { exact: true })).toHaveValue('1801-A');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByLabelText('Filter by solved status')).toHaveValue('all');
    expect(screen.getByLabelText('Filter by latest verdict')).toHaveValue('all');
  });

  it('opens a chosen related lesson and restores its level when returning to Problems', () => {
    window.history.replaceState({ page: 'problems' }, '', '/problems');
    const onStudy = vi.fn();
    window.addEventListener('cf-tracker:practice-topic', onStudy);
    try {
      const entries = [{ ...submissions[0]!, problem: { ...submissions[0]!.problem, tags: ['implementation', 'binary search'] } }];
      const view = renderWithProviders(<Problems submissions={entries} stats={stats} />);
      fireEvent.change(screen.getByLabelText('Related technique'), { target: { value: 'binary-search' } });
      fireEvent.change(screen.getByLabelText('Study level'), { target: { value: 'advanced' } });
      const link = screen.getByRole('link', { name: 'Open Binary search study guide' });
      expect(link).toHaveAttribute('href', '/practice?topic=binary-search&level=advanced');
      fireEvent.click(link);
      expect((onStudy.mock.calls[0][0] as CustomEvent).detail).toEqual({ topicId: 'binary-search', level: 'advanced' });
      const saved = window.history.state;
      view.unmount();
      window.history.replaceState(saved, '', '/problems');
      renderWithProviders(<Problems submissions={entries} stats={stats} />);
      expect(screen.getByLabelText('Related technique')).toHaveValue('binary-search');
      expect(screen.getByLabelText('Study level')).toHaveValue('advanced');
    } finally {
      window.removeEventListener('cf-tracker:practice-topic', onStudy);
    }
  });

  it('restores the table page and selected problem after opening a later row', () => {
    window.history.replaceState({ page: 'problems' }, '', '/problems');
    const entries = Array.from({ length: 105 }, (_, i) => ({ ...submissions[0]!, id: i + 1,
      contestId: 2000 + i, problem: { ...submissions[0]!.problem, contestId: 2000 + i, name: `Fixture ${i + 1}` } }));
    const onSolve = vi.fn();
    window.addEventListener('cf-tracker:solve', onSolve);
    try {
      const view = renderWithProviders(<Problems submissions={entries} stats={stats} />);
      fireEvent.click(screen.getByRole('button', { name: 'Table view' }));
      fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
      fireEvent.click(screen.getByRole('link', { name: 'Fixture 101' }));
      const target = (onSolve.mock.calls[0][0] as CustomEvent).detail;
      expect(target).toEqual({ contestId: 2100, index: 'A', returnTo: 'problems' });
      const solverState = solveHistoryState(target, '/problems', '', window.history.state);
      view.unmount();
      window.history.replaceState(problemsReturnState(target, solverState), '', '/problems');
      renderWithProviders(<Problems submissions={entries} stats={stats} />);
      expect(screen.getByText('Showing 101–105 of 105')).toBeInTheDocument();
      expect(screen.getByLabelText('Problem', { exact: true })).toHaveValue('2100-A');
    } finally {
      window.removeEventListener('cf-tracker:solve', onSolve);
    }
  });
});
