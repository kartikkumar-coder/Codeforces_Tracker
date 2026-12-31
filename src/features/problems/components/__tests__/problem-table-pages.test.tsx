import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ProblemsTable } from '@/features/problems/components/ProblemsTable';
import { readExplorerSnapshot } from '@/features/problems/components/explorerHistory';
import type { ProblemRow } from '@/features/problems/components/types';

const rows: ProblemRow[] = Array.from({ length: 205 }, (_, index) => ({
  key: `${index + 1}-A`, problem: { contestId: index + 1, index: 'A', name: `Problem ${index + 1}`,
    type: 'PROGRAMMING', tags: [] }, submissions: [], accepted: 1, total: 2, acRate: 50,
  verdicts: { OK: 1, WRONG_ANSWER: 1 }, latestVerdict: 'WRONG_ANSWER',
}));

describe('problem table navigation', () => {
  it('browses every page and resets when filters or sorting change', () => {
    const onSort = vi.fn();
    const { rerender } = render(<ProblemsTable rows={rows} onSort={onSort} filterKey="all" />);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1–100 of 205');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Problem 101')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Problem 205')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    rerender(<ProblemsTable rows={rows} onSort={onSort} filterKey="sorted" />);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1–100 of 205');
    rerender(<ProblemsTable rows={rows} onSort={onSort} filterKey="all" />);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1–100 of 205');
  });

  it('rejects invalid history values and bounds stored input', () => {
    expect(readExplorerSnapshot({ page: 'solve', problemExplorer: { searchQuery: 'x' } })).toEqual({});
    const snapshot = readExplorerSnapshot({ page: 'problems', problemExplorer: { searchQuery: 'x'.repeat(500),
      selectedStatus: 'bad', selectedRating: 'bad', sortConfig: { key: 'bad', direction: 'asc' },
      selectedTags: ['graphs', 'graphs', null], cardLimit: 999999,
      studyChoice: { problemId: '1-A', topicId: '../bad', level: 'advanced' } } });
    expect(snapshot.searchQuery).toHaveLength(200);
    expect(snapshot.selectedTags).toEqual(['graphs']);
    expect(snapshot).not.toHaveProperty('selectedStatus');
    expect(snapshot).not.toHaveProperty('sortConfig');
    expect(snapshot).not.toHaveProperty('studyChoice');
    expect(snapshot).not.toHaveProperty('cardLimit');
  });
});
