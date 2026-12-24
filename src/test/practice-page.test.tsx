import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from './setup';
import { waitFor } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { Practice } from '@/pages/Practice';
import { cfApi } from '@/lib/api';
import type { CFProblem } from '@/types';
import type { PracticeQueueItem } from '@/lib/api';

const PROBLEMS: CFProblem[] = [
  { contestId: 2001, index: 'A', name: 'Easy problem', type: 'PROGRAMMING', rating: 1200, tags: ['math'] },
  { contestId: 2001, index: 'B', name: 'Hard problem', type: 'PROGRAMMING', rating: 1400, tags: ['dp'] },
];

function PracticeHarness(props: Omit<ComponentProps<typeof Practice>, 'selectedTarget' | 'onTargetChange'>) {
  const [targets, setTargets] = useState<ReadonlyMap<string, number>>(() => new Map());
  return <Practice {...props} selectedTarget={targets.get(props.handle) ?? null}
    onTargetChange={(target) => setTargets((current) => new Map(current).set(props.handle, target))} />;
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Practice page', () => {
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
    expect(screen.getByText('Loading submission history for recommendations…')).toBeTruthy();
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
    await screen.findByRole('link', { name: /A\. Easy problem/ });
    fireEvent.change(target, { target: { value: '1400' } });
    expect(target).toHaveValue('1400');

    const problemLink = await screen.findByRole('link', { name: /B\. Hard problem/ });
    const recommendation = problemLink.closest('li');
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
    expect(await screen.findByText('2001B. Hard problem')).toBeInTheDocument();
    expect(screen.queryByText(/load older submissions to improve/i)).not.toBeInTheDocument();
  });
});
