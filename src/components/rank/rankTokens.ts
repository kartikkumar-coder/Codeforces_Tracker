import { RANKS } from '@cf-tracker/shared-types';

const rankSlugByName: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(RANKS.map((rank) => [rank.name, rank.abbreviation.toLowerCase()])),
);

/**
 * The CSS gradient variable for a rank, derived from the canonical RANKS list so
 * a new tier can never fall out of the lookup table.
 */
export function rankGradientVar(rankName: string): string {
  return `var(--rank-${rankSlugByName[rankName] ?? 'n'})`;
}

/** The CSS glow variable for a rank, derived from the canonical RANKS list. */
export function rankGlowVar(rankName: string): string {
  return `var(--rank-${rankSlugByName[rankName] ?? 'n'}-glow)`;
}

/**
 * The theme-aware chart colour variable for a rank, derived from the canonical RANKS
 * list so it always resolves to the same token as `getRatingTier`.
 */
export function rankChartVar(rankName: string): string {
  return `var(--chart-rank-${rankSlugByName[rankName] ?? 'n'})`;
}

/** The ink colour drawn on top of a rank fill, per the active theme. */
export function rankInkVar(): string {
  return 'var(--rank-ink)';
}
