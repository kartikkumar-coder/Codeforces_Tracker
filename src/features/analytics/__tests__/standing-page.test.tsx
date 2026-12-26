import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { Overview } from '@/features/analytics/Overview';
import { RANKS } from '@/shared/types';
import type { CFProblemStats, CFRatingChange, CFUser } from '@/shared/types';

const user: CFUser = {
  handle: 'tourist',
  contribution: 118,
  rank: 'specialist',
  rating: 1500,
  maxRank: 'expert',
  maxRating: 1600,
  lastOnlineTimeSeconds: 1_760_100_000,
  registrationTimeSeconds: 1_600_000_000,
  friendOfCount: 92019,
  avatar: 'https://userpic.codeforces.org/no-title.jpg',
};

const stats: CFProblemStats = {
  solvedCount: 3060,
  attemptedCount: 3167,
  ratingDistribution: {},
  tagDistribution: {},
  languageDistribution: {},
  verdictDistribution: {},
  heatmapData: {},
  streakData: { currentStreak: 3, maxStreak: 5, lastSubmissionDate: '2026-01-01' },
};

const emptyDistributionStats: CFProblemStats = {
  ...stats,
  ratingDistribution: {},
  tagDistribution: {},
  languageDistribution: {},
  verdictDistribution: {},
  heatmapData: {},
};

const ratingHistory: CFRatingChange[] = [
  {
    contestId: 1901,
    contestName: 'Codeforces Round 900 (Div. 2)',
    handle: 'tourist',
    rank: 42,
    ratingUpdateTimeSeconds: 1_760_000_000,
    oldRating: 1420,
    newRating: 1470,
  },
  {
    contestId: 1902,
    contestName: 'Codeforces Round 901 (Div. 1)',
    handle: 'tourist',
    rank: 17,
    ratingUpdateTimeSeconds: 1_760_100_000,
    oldRating: 1470,
    newRating: 1500,
  },
];

const noop = () => undefined;

function renderStandingPage(problemStats: CFProblemStats = stats) {
  return render(
    <Overview
      user={user}
      stats={problemStats}
      ratingHistory={ratingHistory}
      onViewProblems={noop}
      onViewContests={noop}
    />
  );
}

describe('Standing page', () => {
  it('shows an unrated profile without implying a rank or rating', () => {
    render(<Overview user={{ ...user, rank: 'unrated', rating: 0, maxRank: 'unrated', maxRating: 0 }}
      stats={emptyDistributionStats} ratingHistory={[]} onViewProblems={noop} onViewContests={noop} />);
    expect(screen.getByText('Unrated')).toBeInTheDocument();
    expect(screen.getByText('Rank progress appears after your first rated contest.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar', { name: 'Progress to next rank' })).not.toBeInTheDocument();
  });

  it('keeps a rated profile with a zero rating distinct from an unrated profile', () => {
    render(<Overview user={{ ...user, rank: 'newbie', rating: 0 }} stats={emptyDistributionStats}
      ratingHistory={ratingHistory} onViewProblems={noop} onViewContests={noop} />);
    expect(screen.getByText('newbie · Rating 0')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Progress to next rank' })).toBeInTheDocument();
  });

  it('leads with the rank ladder, one rung per tier', () => {
    const { container } = renderStandingPage();

    const ladder = container.querySelector('ol[aria-label="Codeforces rank ladder"]');
    expect(ladder).not.toBeNull();
    expect(ladder?.children.length).toBe(RANKS.length);
  });

  it('never renders a bare number: every metric carries a unit, a baseline and an encoding', () => {
    const { container } = renderStandingPage();

    const tiles = Array.from(container.querySelectorAll<HTMLElement>('[data-metric]'));
    expect(tiles.length).toBeGreaterThan(0);

    for (const tile of tiles) {
      expect(tile.getAttribute('data-unit')?.trim() ?? '').not.toBe('');
      expect(tile.getAttribute('data-baseline')?.trim() ?? '').not.toBe('');
      const encoding = tile.querySelector<HTMLElement>(
        '[role="progressbar"], [data-delta], [data-spark], [data-reference]'
      );
      expect(encoding).not.toBeNull();
    }
  });

  it('gives every delta a glyph, so direction never rests on colour alone', () => {
    const { container } = renderStandingPage();

    const deltas = Array.from(container.querySelectorAll<HTMLElement>('[data-delta]'));
    expect(deltas.length).toBeGreaterThan(0);

    for (const delta of deltas) {
      const glyph = delta.querySelector<HTMLElement>('[aria-hidden="true"]');
      expect(glyph?.tagName).toBe('SPAN');
      expect(glyph?.textContent?.trim() ?? '').not.toBe('');
      expect(delta.getAttribute('aria-label') ?? '').toMatch(/increase|decrease|no change/);
    }
  });

  it('indexes the three family pages with their headline values', () => {
    const { container } = renderStandingPage();
    const page = within(container);

    expect(page.getByRole('button', { name: 'Open Solving' })).toBeTruthy();
    expect(page.getByRole('button', { name: 'Open Consistency' })).toBeTruthy();
    expect(page.getByRole('button', { name: 'Open Contests' })).toBeTruthy();

    const family = container.querySelector('section[aria-labelledby="standing-family-index"]');
    const familyText = family?.textContent ?? '';
    expect(familyText).toContain('96.6%');
    expect(familyText).toContain('of attempted problems solved');
    expect(familyText).toMatch(/3\s*days/);
    expect(familyText).toMatch(/\d+\s*contests/);
  });

  it('drops the legacy sections that moved to the solving and consistency pages', () => {
    const { container } = renderStandingPage();
    const page = within(container);

    expect(page.queryByText('Top Tags')).toBeNull();
    expect(page.queryByText('Languages')).toBeNull();
    expect(page.queryByText('Problem Solving Stats')).toBeNull();
    expect(page.queryByText('Quick Actions')).toBeNull();
  });

  it('renders with empty distributions', () => {
    const { container } = renderStandingPage(emptyDistributionStats);

    expect(container.querySelector('ol[aria-label="Codeforces rank ladder"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-metric]').length).toBeGreaterThan(0);
  });

  it.each(['loading', 'error'] as const)('does not present unknown rating history as zero while %s', (ratingStatus) => {
    const { container } = render(
      <Overview user={user} stats={stats} ratingHistory={[]} ratingStatus={ratingStatus}
        onViewProblems={noop} onViewContests={noop} />
    );

    expect(container.querySelector('[data-metric="years-active"]')).toBeNull();
    expect(container.querySelector('[data-metric="rated-contests"]')).toBeNull();
    const family = container.querySelector('section[aria-labelledby="standing-family-index"]');
    expect(family).toHaveTextContent('Rated contests');
    expect(family).toHaveTextContent('Rating history is not available yet.');
    expect(family).not.toHaveTextContent('0 contests');
  });

  it('shows zero rated contests only after an empty rating history succeeds', () => {
    const { container } = render(
      <Overview user={{ ...user, rank: 'Unrated', rating: 0, maxRating: 0 }} stats={stats}
        ratingHistory={[]} ratingStatus="ready" onViewProblems={noop} onViewContests={noop} />
    );

    expect(container).toHaveTextContent('No rated contests yet.');
    expect(container.querySelector('section[aria-labelledby="standing-family-index"]')).toHaveTextContent(/0\s*contests/);
    expect(container.querySelector('[data-metric="years-active"]')).toHaveAttribute('data-baseline', 'no rated contests yet');
  });
});
