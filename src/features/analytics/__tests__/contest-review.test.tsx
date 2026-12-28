import { cfApi, type PracticeQueueItem } from '@/shared/api/api';
import { ContestPractice } from '@/features/analytics/components/overview/ContestPractice';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SubmissionCoverage } from '@/features/analytics/components/SubmissionCoverage';
import { LatestContestReview } from '@/features/analytics/components/overview/LatestContestReview';
import { SUBMISSION_FETCH_LIMIT } from '@/shared/api/limits';
import type { CFContest, CFRatingChange, CFSubmission } from '@/shared/types';

const START = 1_768_000_000;
const ROUND: CFContest = {
  id: 2001,
  name: 'Example round',
  type: 'CF',
  phase: 'FINISHED',
  frozen: false,
  startTimeSeconds: START,
  durationSeconds: 120,
  relativeTimeSeconds: 0,
};
const RATING: CFRatingChange = {
  contestId: ROUND.id,
  contestName: ROUND.name,
  handle: 'tourist',
  rank: 12,
  ratingUpdateTimeSeconds: START + 300,
  oldRating: 1500,
  newRating: 1525,
};

function submission(index: string, seconds: number, verdict: string, contestId = ROUND.id): CFSubmission {
  return {
    id: seconds,
    contestId,
    creationTimeSeconds: START + seconds,
    relativeTimeSeconds: seconds,
    problem: { contestId, index, name: 'Problem ' + index, type: 'PROGRAMMING', tags: [] },
    author: { contestId, members: [{ handle: 'tourist' }] },
    programmingLanguage: 'C++20',
    verdict,
    testset: 'TESTS',
    passedTestCount: 0,
    timeConsumedMillis: 0,
    memoryConsumedBytes: 0,
  };
}

function expandReview() {
  fireEvent.click(screen.getByText('Review latest contest'));
}

describe('LatestContestReview', () => {
  it('uses the latest rated contest and separates in-round solves from upsolves', () => {
    const earlier = { ...RATING, contestId: 2000, contestName: 'Older round', ratingUpdateTimeSeconds: START - 100 };
    render(
      <LatestContestReview
        ratingHistory={[RATING, earlier]}
        contests={[ROUND]}
        submissions={[
          submission('A', 30, 'OK'),
          submission('B', 40, 'WRONG_ANSWER'),
          submission('B', 140, 'OK'),
          submission('C', 60, 'TIME_LIMIT_EXCEEDED'),
          submission('D', 160, 'OK'),
          submission('E', 80, 'OK', 999),
        ]}
      />
    );

    expandReview();
    expect(screen.getByText('Example round')).toBeInTheDocument();
    expect(screen.getByText('Rank #12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Problem A.*Solved during contest/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Problem B.*Solved after contest/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Problem C.*No accepted submission found/ })).toHaveAttribute(
      'href', 'https://codeforces.com/contest/2001/problem/C'
    );
    expect(screen.queryByText(/Problem D|Problem E/)).not.toBeInTheDocument();
  });

  it('links to Codeforces when the contest window cannot be determined', () => {
    render(<LatestContestReview ratingHistory={[RATING]} contests={[]} submissions={[]} />);
    expandReview();

    expect(screen.getByText(/contest timing or submission history is unavailable/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open contest on Codeforces' })).toHaveAttribute(
      'href', 'https://codeforces.com/contest/2001'
    );
  });
});

describe('SubmissionCoverage', () => {
  it('reports the loaded date and warns when the fetch reaches the cap', () => {
    const submissions = Array<CFSubmission>(SUBMISSION_FETCH_LIMIT).fill(submission('A', 30, 'OK'));
    render(<SubmissionCoverage submissions={submissions} onLoadOlder={vi.fn()} />);

    expect(screen.getByText(/showing .* loaded submissions on .* \(UTC\)/i)).toBeInTheDocument();
    expect(screen.getByText(/older submissions may be missing/i)).toBeInTheDocument();
  });

  it('distinguishes unavailable data from an empty history', () => {
    const { rerender } = render(<SubmissionCoverage submissions={null} />);
    expect(screen.getByText(/submission history is unavailable/i)).toBeInTheDocument();

    rerender(<SubmissionCoverage submissions={[]} />);
    expect(screen.getByText(/no submissions are available/i)).toBeInTheDocument();
  });
});

describe('Contest practice queue', () => {
  it('reloads the account queue when the user returns to the tab', async () => {
    const item: PracticeQueueItem = { contestId: 2001, index: 'C', name: 'Problem C', solved: false };
    const read = vi.mocked(localStorage.getItem).mockReturnValue(null);
    let server: PracticeQueueItem[] = [];
    const list = vi.spyOn(cfApi, 'listPractice').mockImplementation(async () => [...server]);
    const progress = vi.spyOn(cfApi, 'getPracticeProgress').mockResolvedValue({ saved: 1, solved: 1 });
    const problems = vi.spyOn(cfApi, 'getPracticeCatalogPage').mockResolvedValue({ problems: [], nextOffset: null, version: 'fixture', total: 0 });
    try {
      render(<ContestPractice ratingHistory={[RATING]} contests={[ROUND]} handle="tourist" accountId="account-first" submissions={[]} />);
      await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
      server = [item];
      fireEvent(document, new Event('visibilitychange'));
      await waitFor(() => expect(screen.getByRole('link', { name: /Problem C/ })).toBeInTheDocument());
      expect(await screen.findByText(/1 saved · 1 solved/)).toBeInTheDocument();
      expect(list).toHaveBeenCalledTimes(2);
    } finally {
      list.mockRestore();
      progress.mockRestore();
      problems.mockRestore();
      read.mockReset();
    }
  });

  it('imports a browser queue and synchronizes solved status across reloads', async () => {
    let server: PracticeQueueItem[] = [];
    const local: PracticeQueueItem = { contestId: 2001, index: 'C', name: 'Problem C', solved: false };
    const read = vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify([local]));
    const remove = vi.mocked(localStorage.removeItem);
    const list = vi.spyOn(cfApi, 'listPractice').mockImplementation(async () => [...server]);
    vi.spyOn(cfApi, 'getPracticeProgress').mockResolvedValue({ saved: 1, solved: 1 });
    const save = vi.spyOn(cfApi, 'savePractice').mockImplementation(async (_handle, _account, item) => {
      server = [...server.filter(entry => entry.contestId !== item.contestId || entry.index !== item.index), item];
      return [...server];
    });
    vi.spyOn(cfApi, 'markPracticeSolved').mockImplementation(async (_handle, _account, item) => {
      server = server.map(entry => entry.contestId === item.contestId && entry.index === item.index ? item : entry);
      return [...server];
    });
    vi.spyOn(cfApi, 'getPracticeCatalogPage').mockResolvedValue({ problems: [], nextOffset: null, version: 'fixture', total: 0 });
    const review = { ratingHistory: [RATING], contests: [ROUND], handle: 'tourist', accountId: 'account-first' };
    try {
      const first = render(<ContestPractice {...review} submissions={[submission('C', 60, 'WRONG_ANSWER')]} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Import browser queue' }));
      await waitFor(() => expect(screen.getByRole('link', { name: /Problem C/ })).toBeInTheDocument());
      expect(remove).toHaveBeenCalled();
      first.unmount();

      render(<ContestPractice {...review} submissions={[submission('C', 140, 'OK')]} />);
      await waitFor(() => expect(server[0]?.solved).toBe(true));
      expect(screen.getByText('Solved')).toBeInTheDocument();
      expect(list).toHaveBeenCalled();
      expect(save).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      read.mockReset();
    }
  });
});
