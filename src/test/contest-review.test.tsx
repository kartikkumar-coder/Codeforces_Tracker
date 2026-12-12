import { ContestPractice } from '@/components/overview/ContestPractice';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SubmissionCoverage } from '@/components/SubmissionCoverage';
import { LatestContestReview } from '@/components/overview/LatestContestReview';
import { SUBMISSION_FETCH_LIMIT } from '@/lib/stats';
import type { CFContest, CFRatingChange, CFSubmission } from '@/types';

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
  it('saves a missed problem, restores it and remembers its accepted result', () => {
    const storage = new Map<string, string>();
    const read = vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    const write = vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
    const missed = submission('C', 60, 'WRONG_ANSWER');
    const review = { ratingHistory: [RATING], contests: [ROUND], handle: 'tourist' };
    try {
      const first = render(<ContestPractice {...review} accountId="account-first" submissions={[missed]} />);
      expandReview();
      fireEvent.click(screen.getByRole('button', { name: 'Save for practice: Problem C' }));
      const queue = () => within(screen.getByRole('region', { name: 'Practice queue' }));
      expect(queue().getByRole('link', { name: /Problem C/ })).toHaveAttribute('href', 'https://codeforces.com/contest/2001/problem/C');
      expect(queue().getByText('To do')).toBeInTheDocument();
      first.unmount();

      const second = render(<ContestPractice {...review} accountId="account-first" submissions={[missed, submission('C', 140, 'OK')]} />);
      expect(queue().getByText('Solved')).toBeInTheDocument();
      second.unmount();

      const third = render(<ContestPractice {...review} accountId="account-first" submissions={null} />);
      expect(queue().getByText('Solved')).toBeInTheDocument();
      third.rerender(<ContestPractice {...review} accountId="account-second" submissions={null} />);
      expect(queue().queryByRole('link')).not.toBeInTheDocument();
      third.rerender(<ContestPractice {...review} accountId="account-first" submissions={null} />);
      fireEvent.click(queue().getByRole('button', { name: 'Remove Problem C from practice queue' }));
      expect(queue().queryByRole('link')).not.toBeInTheDocument();
    } finally {
      read.mockReset();
      write.mockReset();
    }
  });
});
