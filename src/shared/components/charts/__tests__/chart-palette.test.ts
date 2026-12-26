import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { render } from '@testing-library/react';
import { RANKS } from '@cf-tracker/shared-types';
import {
  CHART_SERIES_COUNT,
  getLanguageColor,
  getRatingColor,
  getRatingColorAlpha,
  getRatingTier,
  getSeriesColor,
  getVerdictColor,
  getVerdictColorAlpha,
} from '@/shared/theme/palette';
import { RankBadge } from '@/shared/components/rank/RankBadge';
import { RankProgressBar } from '@/shared/components/rank/RankProgressBar';
import { rankChartVar, rankInkVar } from '@/shared/components/rank/rankTokens';

const RAW_HEX_PATTERN = /#(?:[0-9a-f]{3}|[0-9a-f]{6})/i;

describe('chart palette', () => {
  it('maps a rating to its canonical Codeforces tier', () => {
    expect(getRatingTier(2650).abbreviation).toBe('IGM');
    expect(getRatingTier(2650).name).toBe('International Grandmaster');
    expect(getRatingTier(2500).abbreviation).toBe('GM');
    expect(getRatingTier(2350).abbreviation).toBe('IM');
    expect(getRatingTier(2150).abbreviation).toBe('M');
    expect(getRatingTier(0).abbreviation).toBe('N');
  });

  it('exposes a theme-aware token for every rank', () => {
    for (const rank of RANKS) {
      const tier = getRatingTier(rank.minRating);
      expect(tier.color).toBe(`rgb(var(--chart-rank-${rank.abbreviation.toLowerCase()}))`);
      expect(tier.minRating).toBe(rank.minRating);
      expect(tier.maxRating).toBe(rank.maxRating);
    }
  });

  it('builds the alpha variant from the same token', () => {
    expect(getRatingColorAlpha(2650, 0.12)).toBe('rgb(var(--chart-rank-igm) / 0.12)');
    expect(getRatingColor(2650)).toBe(getRatingTier(2650).color);
  });

  it('distinguishes a challenged solution from a wrong answer', () => {
    expect(getVerdictColor('CHALLENGED')).not.toBe(getVerdictColor('WRONG_ANSWER'));
    expect(getVerdictColor('CHALLENGED')).toBe('rgb(var(--chart-verdict-challenged))');
    expect(getVerdictColor('WRONG_ANSWER')).toBe('rgb(var(--chart-verdict-wrong-answer))');
  });

  it('falls back to the unknown verdict token', () => {
    expect(getVerdictColor('NOPE')).toBe('rgb(var(--chart-verdict-unknown))');
    expect(getVerdictColor('')).toBe('rgb(var(--chart-verdict-unknown))');
  });

  it('builds the verdict alpha variant', () => {
    expect(getVerdictColorAlpha('OK', 0.12)).toBe('rgb(var(--chart-verdict-ok) / 0.12)');
  });

  it('gives a language one stable colour from the categorical ramp', () => {
    const languages = [
      'GNU C++17',
      'GNU C++20',
      'Python 3',
      'Java 17',
      'Rust',
      'Go',
      'Kotlin',
      'JavaScript',
      'TypeScript',
      'C#',
    ];
    const ramp = Array.from({ length: CHART_SERIES_COUNT }, (_, index) => getSeriesColor(index));

    for (const language of languages) {
      expect(ramp).toContain(getLanguageColor(language));
    }
    const slots = new Set(languages.map((language) => getLanguageColor(language)));
    expect(slots.size).toBeGreaterThanOrEqual(5);
  });

  it('cycles the categorical series ramp', () => {
    expect(getSeriesColor(0)).toBe(getSeriesColor(CHART_SERIES_COUNT));
    expect(getSeriesColor(0)).not.toBe(getSeriesColor(1));
    expect(getSeriesColor(-1)).toBe(getSeriesColor(CHART_SERIES_COUNT - 1));
  });
});

describe('rank tokens', () => {
  it('maps a rank name to its theme-aware chart token', () => {
    expect(rankChartVar('Legendary Grandmaster')).toBe('var(--chart-rank-lgm)');
    expect(rankChartVar('Not A Real Rank')).toBe('var(--chart-rank-n)');
  });

  it('exposes the theme-aware ink token for rank fills', () => {
    expect(rankInkVar()).toBe('var(--rank-ink)');
  });

  it('renders the rank progress bar without any raw hex colour', () => {
    const { container } = render(createElement(RankProgressBar, { rating: 1500 }));
    const markup = renderToStaticMarkup(createElement(RankProgressBar, { rating: 1500 }));

    expect(container.innerHTML).not.toMatch(RAW_HEX_PATTERN);
    expect(markup).not.toMatch(RAW_HEX_PATTERN);
    expect(markup).toContain('rgb(var(--chart-rank-');
  });

  it('renders the rank badge without any raw hex colour', () => {
    const { container } = render(createElement(RankBadge, { rating: 1500 }));
    const markup = renderToStaticMarkup(createElement(RankBadge, { rating: 1500 }));

    expect(container.innerHTML).not.toMatch(RAW_HEX_PATTERN);
    expect(markup).not.toMatch(RAW_HEX_PATTERN);
    expect(markup).toContain('rgb(var(--rank-ink))');
  });
});
