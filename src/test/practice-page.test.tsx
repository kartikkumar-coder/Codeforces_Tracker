import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from './setup';
import { waitFor } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { Practice } from '@/pages/Practice';
import { cfApi } from '@/lib/api';
import type { CFProblem } from '@/types';
import type { PracticeQueueItem } from '@/lib/api';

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

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Practice page', () => {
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
    expect(await screen.findByRole('heading', { name: 'Foundation study material' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark this study material complete' }));
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(await screen.findByRole('heading', { name: 'Advanced study material' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Advanced study' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Implementation problem bank' })).toBeInTheDocument();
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
    expect(screen.getByText('Algorithm outline and complexity')).toBeInTheDocument();
    expect(screen.getByText('Check your understanding')).toBeInTheDocument();
    await screen.findByRole('button', { name: /Proficient.*Rating/ });
    fireEvent.click(screen.getByRole('button', { name: /Proficient.*Rating/ }));
    await screen.findByRole('link', { name: /^A[.] Easy problem/ });
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark practiced in this browser' })[0]);
    expect(screen.getByText(/1 distinct problems completed · 0 accepted on Codeforces/)).toBeInTheDocument();
    unmount();
    render(<PracticeHarness {...props} />);
    expect(await screen.findByText(/1 distinct problems completed · 0 accepted on Codeforces/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Your browser practice records'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo record' }));
    expect(screen.getByText(/0 distinct problems completed · 0 accepted on Codeforces/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'dp' } });
    expect(screen.getByRole('heading', { name: 'Dynamic programming' })).toBeInTheDocument();
    expect(screen.getByText(/This topic starts above your selected target/)).toBeInTheDocument();
  });

  it('scopes a manual target to its handle while keeping that handle\'s choice', async () => {
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({
      problems: [...PROBLEMS, { ...PROBLEMS[0], contestId: 2002, rating: 3400 }],
      problemStatistics: [],
    });
    const props = { accountId: null, submissions: [], canLoadOlder: false };
    const { rerender } = render(<PracticeHarness {...props} handle="alpha" rating={1300} />);
    const target = screen.getByLabelText('Target problem rating');
    await waitFor(() => expect(target).toBeEnabled());
    expect(target).toHaveValue('1200');
    fireEvent.change(target, { target: { value: '1400' } });
    expect(target).toHaveValue('1400');

    rerender(<PracticeHarness {...props} handle="beta" rating={3408} />);
    expect(target).toHaveValue('3400');

    rerender(<PracticeHarness {...props} handle="alpha" rating={1300} />);
    expect(target).toHaveValue('1400');
  });

  it('keeps the profile target while the problem set loads and follows a newly loaded rating', async () => {
    let resolve!: (value: { problems: CFProblem[]; problemStatistics: [] }) => void;
    vi.spyOn(cfApi, 'getProblems').mockReturnValue(new Promise(r => { resolve = r; }));
    const { rerender } = render(<PracticeHarness accountId={null} handle="tourist" rating={0} submissions={null} submissionsLoading canLoadOlder={false} />);
    rerender(<PracticeHarness accountId={null} handle="tourist" rating={3408} submissions={null} submissionsLoading canLoadOlder={false} />);
    const target = screen.getByLabelText('Target problem rating');
    expect(target).toHaveValue('3400');
    expect(target).toBeDisabled();
    expect(screen.getByText(/Loading Codeforces history/)).toBeTruthy();
    expect(screen.queryByText(/0 problems/)).toBeNull();
    resolve({ problems: [{ ...PROBLEMS[0], rating: 3400 }], problemStatistics: [] });
    await waitFor(() => expect(target).toBeEnabled());
    expect(target).toHaveValue('3400');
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

    const target = screen.getByLabelText('Target problem rating');
    await screen.findByRole('button', { name: /Proficient.*Rating/ });
    fireEvent.click(screen.getByRole('button', { name: /Proficient.*Rating/ }));
    await screen.findByRole('link', { name: /^A[.] Easy problem/ });
    fireEvent.change(target, { target: { value: '1400' } });
    expect(target).toHaveValue('1400');

    const problemLink = await screen.findByRole('link', { name: /^B[.] Hard problem/ });
    const recommendation = problemLink.closest('article');
    if (!recommendation) throw new Error('Expected a recommendation row for the second problem');
    fireEvent.click(within(recommendation).getByRole('button', { name: 'Save to practice' }));
    await waitFor(() => {
      expect(add).toHaveBeenCalledWith('tourist', {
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
