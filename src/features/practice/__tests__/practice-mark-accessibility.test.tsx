import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPracticeCatalogFromProblems } from '@/testing/practiceCatalogFixture';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { Practice } from '@/features/practice/Practice';
import { learningStorageKey } from '@/features/practice/model/learning';
import { cfApi } from '@/shared/api/api';
import type { CFProblem } from '@/shared/types';

const problem: CFProblem = {
  contestId: 2001, index: 'A', name: 'Keyboard exercise', type: 'PROGRAMMING', rating: 800, tags: ['implementation'],
};
const props = { accountId: null, handle: '', rating: 800, selectedTarget: null, onTargetChange: vi.fn(), submissions: null, canLoadOlder: false };
let storage: Map<string, string>;

beforeEach(() => {
  mockPracticeCatalogFromProblems();
  storage = new Map();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: [problem], problemStatistics: [] });
  vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [], stale: false });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('mark practiced keyboard feedback', () => {
  it('moves focus to the practice heading when a recommendation disappears', async () => {
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const heading = screen.getByRole('heading', { name: 'Practice this topic' });
    const section = heading.closest('section')!;
    const mark = within(section).getAllByRole('button', { name: 'Mark practiced in this browser' })[0];
    mark.focus();
    fireEvent.click(mark);
    expect(heading).toHaveFocus();
    expect(within(section).getByText('2001A marked practiced in this browser.')).toHaveAttribute('role', 'status');
    const saved = JSON.parse(storage.get(learningStorageKey(null, ''))!);
    expect(saved.practiced[0].recordedAt).toEqual(expect.any(Number));
    expect(saved.practiced[0].recordedAt).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /^A[.] Keyboard exercise/ })).not.toBeInTheDocument();
  });

  it('keeps keyboard focus in the bank when the default filter hides the marked row', async () => {
    render(<Practice {...props} />);
    const heading = await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const bank = heading.closest('section')!;
    const mark = within(bank).getByRole('button', { name: 'Mark practiced in this browser' });
    mark.focus();
    fireEvent.click(mark);
    expect(heading).toHaveFocus();
    expect(within(bank).getByText('2001A marked practiced in this browser.')).toHaveAttribute('role', 'status');
    expect(within(bank).queryByRole('link', { name: /2001A/ })).not.toBeInTheDocument();
  });

  it('reports a failed learning write and retains the storage retry', async () => {
    const key = learningStorageKey(null, '');
    vi.mocked(localStorage.setItem).mockImplementation((name, value) => {
      if (name === key) throw new Error('quota');
      storage.set(name, value);
    });
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const heading = screen.getByRole('heading', { name: 'Practice this topic' });
    const section = heading.closest('section')!;
    const mark = within(section).getAllByRole('button', { name: 'Mark practiced in this browser' })[0];
    mark.focus();
    fireEvent.click(mark);
    expect(heading).toHaveFocus();
    expect(within(section).getByText(/2001A could not be saved/)).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: 'Retry learning storage' })).toBeInTheDocument();
    expect(storage.has(key)).toBe(false);
  });
});
