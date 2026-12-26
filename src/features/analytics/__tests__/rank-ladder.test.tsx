import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RankLadder } from '@/features/analytics/components/overview/RankLadder';
import { RANKS } from '@/shared/types';

function rungs(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('li[data-tier]'));
}

describe('RankLadder', () => {
  it('renders one rung per Codeforces tier', () => {
    const { container } = render(<RankLadder currentRating={1500} maxRating={1600} />);
    expect(rungs(container)).toHaveLength(RANKS.length);
  });

  it('marks the tier holding the current rating', () => {
    const { container } = render(<RankLadder currentRating={1500} maxRating={1600} />);
    const current = container.querySelector<HTMLElement>('li[data-state="current"]');
    expect(current).not.toBeNull();
    expect(current?.getAttribute('data-tier')).toBe('S');
    expect(current?.getAttribute('aria-current')).toBe('true');
  });

  it('separates conquered tiers from locked ones', () => {
    const { container } = render(<RankLadder currentRating={1500} maxRating={1600} />);
    const states = rungs(container).map((rung) => rung.getAttribute('data-state'));
    expect(states).toContain('conquered');
    expect(states).toContain('locked');
    expect(states).toContain('current');
  });

  it('headlines the distance to the next tier', () => {
    render(<RankLadder currentRating={1500} maxRating={1600} />);
    expect(screen.getByText('100')).toBeTruthy();
    expect(screen.getByText('rating points')).toBeTruthy();
    expect(screen.getByText('to Expert')).toBeTruthy();
  });

  it('reports the highest tier instead of a gap', () => {
    const { container } = render(<RankLadder currentRating={3500} maxRating={3800} />);
    expect(screen.getByText('highest tier reached')).toBeTruthy();
    expect(container.textContent).not.toContain('rating points');
  });

  it('ghosts the personal best on its tier', () => {
    const { container } = render(<RankLadder currentRating={1500} maxRating={2400} />);
    const maxRung = container.querySelector<HTMLElement>('li[data-max="true"]');
    expect(maxRung).not.toBeNull();
    expect(maxRung?.getAttribute('data-tier')).toBe('GM');
  });

  it('shows no personal-best marker without a best', () => {
    const { container } = render(<RankLadder currentRating={1500} maxRating={0} />);
    expect(container.querySelector('li[data-max="true"]')).toBeNull();
  });

  it('summarises the standing for screen readers', () => {
    const { container } = render(<RankLadder currentRating={1500} maxRating={1600} />);
    expect(container.textContent).toContain('Current tier Specialist at 1,500.');
    expect(container.textContent).toContain('100 rating points to Expert.');
    expect(container.textContent).toContain('Personal best 1,600.');
  });
});
