import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from './setup';
import { waitFor } from '@testing-library/react';
import { Practice } from '@/pages/Practice';
import { cfApi } from '@/lib/api';
import type { CFProblem } from '@/types';
import type { PracticeQueueItem } from '@/lib/api';

const PROBLEMS: CFProblem[] = [
  { contestId: 2001, index: 'A', name: 'Easy problem', type: 'PROGRAMMING', rating: 1200, tags: ['math'] },
  { contestId: 2001, index: 'B', name: 'Hard problem', type: 'PROGRAMMING', rating: 1400, tags: ['dp'] },
];

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Practice page', () => {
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
      <Practice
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
