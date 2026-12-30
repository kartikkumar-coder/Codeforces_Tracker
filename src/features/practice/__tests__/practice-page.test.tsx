import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPracticeCatalogFromProblems } from '@/testing/practiceCatalogFixture';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { waitFor } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { Practice } from '@/features/practice/Practice';
import { cfApi } from '@/shared/api/api';
import type { CFProblem } from '@/shared/types';
import type { PracticeQueueItem } from '@/shared/api/api';

const PROBLEMS: CFProblem[] = [
  { contestId: 2001, index: 'A', name: 'Easy problem', type: 'PROGRAMMING', rating: 1200, tags: ['implementation'] },
  { contestId: 2001, index: 'B', name: 'Hard problem', type: 'PROGRAMMING', rating: 1400, tags: ['implementation'] },
];

function PracticeHarness(props: Omit<ComponentProps<typeof Practice>, 'selectedTarget' | 'onTargetChange'>) {
  const [targets, setTargets] = useState<ReadonlyMap<string, number>>(() => new Map());
  return <Practice {...props} selectedTarget={targets.get(props.handle) ?? null}
    onTargetChange={(target) => setTargets((current) => {
      const next = new Map(current);
      if (target === null) next.delete(props.handle);
      else next.set(props.handle, target);
      return next;
    })} />;
}

beforeEach(() => { mockPracticeCatalogFromProblems(); vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [], stale: false }); });

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Practice page', () => {
  it('explains a stale problem list and retries until a fresh list arrives', async () => {
    const getProblems = vi.spyOn(cfApi, 'getProblems')
      .mockResolvedValueOnce({ problems: PROBLEMS, problemStatistics: [], stale: true })
      .mockResolvedValue({ problems: PROBLEMS, problemStatistics: [] });
    render(<PracticeHarness accountId={null} handle="" rating={800} submissions={null} canLoadOlder={false} />);
    expect(await screen.findByText(/Showing a previously cached problem list/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry problems' }));
    await waitFor(() => expect(screen.queryByText(/Showing a previously cached problem list/)).not.toBeInTheDocument());
    expect(getProblems).toHaveBeenCalledTimes(2);
  });

  it('separates study and problems by mastery level and remembers study marks per topic', async () => {
    const storage = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
    const problems = [800, 1000, 1200, 1500].map((rating, i) => ({
      contestId: 3000 + i, index: 'A', name: 'Level ' + rating, type: 'PROGRAMMING', rating, tags: ['implementation'],
    }));
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems, problemStatistics: [] });
    const props = { accountId: null, handle: '', rating: 800, submissions: null, canLoadOlder: false };
    const { unmount } = render(<PracticeHarness {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    expect(await screen.findByRole('heading', { name: 'Foundation study material' }, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark this study material complete' }));
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(await screen.findByRole('heading', { name: 'Advanced study material' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Advanced study' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Implementation problem bank' })).toBeInTheDocument();
    expect(screen.getByLabelText('Implementation pseudocode')).toBeInTheDocument();
    expect(screen.getByText('Derive a safe event order')).toBeInTheDocument();
    const bank = screen.getByRole('heading', { name: 'Implementation problem bank' }).closest('section')!;
    expect(within(bank).getByRole('link', { name: /Level 1500/ })).toBeInTheDocument();
    expect(within(bank).queryByRole('link', { name: /Level 800/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark this study material complete' }));
    expect(screen.getByText('2 of 4 study units completed')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'dp' } });
    expect(screen.getByText('0 of 4 study units completed')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'implementation' } });
    unmount();
    render(<PracticeHarness {...props} />);
    expect(await screen.findByText('2 of 4 study units completed')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Studied · undo' }));
    expect(screen.getByText('1 of 4 study units completed')).toBeInTheDocument();
  });

  it('teaches a topic and keeps reversible browser practice records across visits', async () => {
    const storage = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: PROBLEMS, problemStatistics: [] });
    const props = { accountId: null, handle: '', rating: 1200, submissions: null, canLoadOlder: false };
    const { unmount } = render(<PracticeHarness {...props} />);
    expect(await screen.findByRole('heading', { name: 'Implementation' })).toBeInTheDocument();
    expect(screen.getAllByText('Worked example').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Choosing the technique')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check your reasoning' })).toBeInTheDocument();
    expect(screen.getByText(/The states are 2 → 5 → 10/)).not.toBeVisible();
    fireEvent.click(screen.getByText('Show a hint'));
    expect(screen.getByText(/Apply each operation to the updated value/)).toBeVisible();
    fireEvent.click(screen.getByText('Show reasoning'));
    expect(screen.getByText(/The states are 2 → 5 → 10/)).toBeVisible();
    await screen.findByRole('button', { name: /Proficient.*Rating/ });
    fireEvent.click(screen.getByRole('button', { name: /Proficient.*Rating/ }));
    await screen.findByRole('link', { name: /^A[.] Easy problem/ });
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark practiced in this browser' })[0]);
    expect(screen.getByText(/1 distinct problems recorded · 0 accepted on Codeforces · 1 self reported only/)).toBeInTheDocument();
    unmount();
    render(<PracticeHarness {...props} />);
    expect(await screen.findByText(/1 distinct problems recorded · 0 accepted on Codeforces · 1 self reported only/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Your browser practice records'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo record' }));
    expect(screen.getByText(/0 distinct problems recorded · 0 accepted on Codeforces · 0 self reported only/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'dp' } });
    expect(screen.getByRole('heading', { name: 'Dynamic programming' })).toBeInTheDocument();
    expect(screen.getByText('Adjust problem difficulty')).toBeInTheDocument();
  });

  it('scopes a manual target to its handle while keeping that handle\'s choice', async () => {
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({
      problems: [...PROBLEMS, { ...PROBLEMS[0], contestId: 2002, rating: 3400 }],
      problemStatistics: [],
    });
    const props = { accountId: null, submissions: [], canLoadOlder: false };
    const { rerender } = render(<PracticeHarness {...props} handle="alpha" rating={1300} />);
    await screen.findByRole('heading', { name: 'Foundation study material' });
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    fireEvent.click(screen.getByText('Adjust problem difficulty'));
    const target = screen.getByLabelText('Preferred problem rating');
    expect(target).toHaveValue('auto');
    fireEvent.change(target, { target: { value: '1700' } });
    expect(target).toHaveValue('1700');
    expect(within(screen.getByRole('region', { name: 'Learning profile' }))
      .getByText(`Selected difficulty ${(1700).toLocaleString()} · progress saved in this browser`)).toBeInTheDocument();

    rerender(<PracticeHarness {...props} handle="beta" rating={3408} />);
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(screen.getByLabelText('Preferred problem rating')).toHaveValue('auto');

    rerender(<PracticeHarness {...props} handle="alpha" rating={1300} />);
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(screen.getByLabelText('Preferred problem rating')).toHaveValue('1700');
  });

  it('updates automatic difficulty from the profile and preserves a manual choice while problems load', async () => {
    let resolve!: (value: { problems: CFProblem[]; problemStatistics: [] }) => void;
    vi.spyOn(cfApi, 'getProblems').mockReturnValue(new Promise(r => { resolve = r; }));
    const { rerender } = render(<PracticeHarness accountId={null} handle="tourist" rating={0} submissions={null} submissionsLoading canLoadOlder={false} />);
    await screen.findByRole('heading', { name: 'Foundation study material' });
    fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'dp' } });
    fireEvent.click(screen.getByRole('button', { name: /Proficient.*Rating/ }));
    rerender(<PracticeHarness accountId={null} handle="tourist" rating={1900} submissions={null} submissionsLoading canLoadOlder={false} />);
    expect(screen.getByText(/Problems are ordered near 1,900/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Adjust problem difficulty'));
    const target = screen.getByLabelText('Preferred problem rating');
    fireEvent.change(target, { target: { value: '1800' } });
    expect(target).toHaveValue('1800');
    expect(screen.getByText(/Loading Codeforces history/)).toBeTruthy();
    expect(screen.queryByText(/0 problems/)).toBeNull();
    resolve({ problems: [{ ...PROBLEMS[0], rating: 3400 }], problemStatistics: [] });
    await screen.findByRole('heading', { name: 'Dynamic programming problem bank' });
    expect(target).toHaveValue('1800');
    fireEvent.change(target, { target: { value: 'auto' } });
    expect(screen.getByText(/Problems are ordered near 1,900/)).toBeInTheDocument();
  });

  it('keeps a saved preference across levels, resets to automatic and reveals the matching lab', async () => {
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: PROBLEMS, problemStatistics: [] });
    render(<PracticeHarness accountId={null} handle="" rating={1200} submissions={null} canLoadOlder={false} />);
    await screen.findByRole('heading', { name: 'Foundation study material' });
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(await screen.findByRole('heading', { name: 'Practice lab' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Review the solution'));
    expect(screen.getByText(/After each event, the balance equals/)).toBeVisible();
    fireEvent.click(screen.getByText('View GNU C++17 reference'));
    expect(screen.getByLabelText('GNU C++17 lab reference')).toHaveTextContent('long long replay');
    fireEvent.click(screen.getByText('Adjust problem difficulty'));
    const target = screen.getByLabelText('Preferred problem rating');
    fireEvent.change(target, { target: { value: '1700' } });
    fireEvent.click(screen.getByRole('button', { name: /Foundation.*Rating/ }));
    expect(target).toHaveValue('900');
    expect(screen.getByText(/Your saved preference is 1,700/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Practice lab' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(target).toHaveValue('1700');
    expect(await screen.findByText(/After each event, the balance equals/)).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Foundation.*Rating/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 900 as preference' }));
    expect(target).toHaveValue('900');
    fireEvent.change(target, { target: { value: 'auto' } });
    expect(target).toHaveValue('auto');
    expect(screen.queryByText(/Your saved preference is 1,700/)).not.toBeInTheDocument();
  });

  it('copies the displayed reference and reports clipboard failures', async () => {
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: PROBLEMS, problemStatistics: [] });
    const writeText = vi.mocked(navigator.clipboard.writeText);
    writeText.mockResolvedValue(undefined);
    try {
      render(<PracticeHarness accountId={null} handle="" rating={1200} submissions={null} canLoadOlder={false} />);
      await screen.findByRole('heading', { name: 'Foundation study material' });
      fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
      fireEvent.click(await screen.findByText('View GNU C++17 reference'));
      fireEvent.click(screen.getByRole('button', { name: 'Copy C++ reference' }));
      expect(await screen.findByText('Reference copied.')).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('long long replay'));
      writeText.mockRejectedValueOnce(new Error('Clipboard unavailable'));
      fireEvent.click(screen.getByRole('button', { name: 'Copy C++ reference' }));
      expect(await screen.findByText(/Could not copy/)).toBeInTheDocument();
    } finally {
      writeText.mockReset().mockResolvedValue(undefined);
    }
  });

  it('adjusts the recommendation target and saves a problem to the account queue', async () => {
    const saved: PracticeQueueItem = {
      contestId: 2001,
      index: 'B',
      name: 'Hard problem',
      solved: false,
      savedAt: 1765584000000,
      solvedAt: null,
    };
    const queue: PracticeQueueItem[] = [saved];
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: PROBLEMS, problemStatistics: [] });
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([]);
    const add = vi.spyOn(cfApi, 'savePractice').mockResolvedValue(queue);

    render(
      <PracticeHarness
        accountId="account-1"
        handle="tourist"
        rating={1300}
        submissions={[]}
        canLoadOlder={false}
      />
    );

    await screen.findByRole('button', { name: /Proficient.*Rating/ });
    fireEvent.click(screen.getByRole('button', { name: /Proficient.*Rating/ }));
    await screen.findByRole('link', { name: /^A[.] Easy problem/ });
    fireEvent.click(screen.getByText('Adjust problem difficulty'));
    const target = screen.getByLabelText('Preferred problem rating');
    fireEvent.change(target, { target: { value: '1400' } });
    expect(target).toHaveValue('1400');

    const problemLink = await screen.findByRole('link', { name: /^B[.] Hard problem/ });
    const recommendation = problemLink.closest('article');
    if (!recommendation) throw new Error('Expected a recommendation row for the second problem');
    fireEvent.click(within(recommendation).getByRole('button', { name: 'Save to practice' }));
    await waitFor(() => {
      expect(add).toHaveBeenCalledWith('tourist', 'account-1', {
        contestId: 2001,
        index: 'B',
        name: 'Hard problem',
        solved: false,
        savedAt: expect.any(Number),
      });
    });
    const queueSection = screen.getByRole('heading', { name: 'Your practice queue' }).closest('section')!;
    expect(await within(queueSection).findByText('2001B. Hard problem')).toBeInTheDocument();
    expect(screen.queryByText(/load older submissions to improve/i)).not.toBeInTheDocument();
  });
});
