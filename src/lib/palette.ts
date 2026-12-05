import { RANKS, getRankInfo } from '@cf-tracker/shared-types';

/**
 * The single colour source of truth for every visual representation in the app.
 *
 * Identity (rank names, abbreviations, thresholds) comes from shared-types `RANKS`.
 * Colour comes from the `--chart-*` CSS custom properties defined in src/index.css,
 * so every chart follows the active theme and the user's colour-scheme picker
 * (which rewrites `--primary` and friends) can never repaint a chart.
 */

export interface RankTier {
  readonly name: string;
  readonly abbreviation: string;
  readonly color: string;
  readonly minRating: number;
  readonly maxRating: number;
}

export class ChartPaletteError extends Error {
  readonly code: 'DUPLICATE_RANK_TOKEN' | 'INVALID_RANK_TOKEN';

  constructor(code: ChartPaletteError['code'], message: string) {
    super(message);
    this.name = 'ChartPaletteError';
    this.code = code;
  }
}

export const CHART_SERIES_COUNT = 8;

const RANK_TOKEN_PREFIX = '--chart-rank-';

const rankTokenSlugs: readonly string[] = RANKS.map((rank) => rank.abbreviation.toLowerCase());

const uniqueRankTokenSlugs: ReadonlySet<string> = new Set(rankTokenSlugs);

if (uniqueRankTokenSlugs.size !== rankTokenSlugs.length) {
  throw new ChartPaletteError(
    'DUPLICATE_RANK_TOKEN',
    `Rank abbreviations must map to unique chart tokens: ${rankTokenSlugs.join(', ')}`,
  );
}

const invalidRankTokenSlugs = rankTokenSlugs.filter((slug) => slug.length === 0);

if (invalidRankTokenSlugs.length > 0) {
  throw new ChartPaletteError(
    'INVALID_RANK_TOKEN',
    `Every rank needs a chart token; missing for ${invalidRankTokenSlugs.join(', ')}`,
  );
}

function rankTokenSlug(rating: number): string {
  return getRankInfo(rating).abbreviation.toLowerCase();
}

/** The canonical tier for a rating: name, abbreviation, theme-aware colour and bounds. */
export function getRatingTier(rating: number): RankTier {
  const info = getRankInfo(rating);
  return {
    name: info.name,
    abbreviation: info.abbreviation,
    color: `rgb(var(${RANK_TOKEN_PREFIX}${info.abbreviation.toLowerCase()}))`,
    minRating: info.minRating,
    maxRating: info.maxRating,
  };
}

/** Theme-aware colour for a rating's tier. */
export function getRatingColor(rating: number): string {
  return `rgb(var(${RANK_TOKEN_PREFIX}${rankTokenSlug(rating)}))`;
}

/** Theme-aware colour for a rating's tier at a given alpha (0-1). */
export function getRatingColorAlpha(rating: number, alpha: number): string {
  return `rgb(var(${RANK_TOKEN_PREFIX}${rankTokenSlug(rating)}) / ${alpha})`;
}

const UNKNOWN_VERDICT_TOKEN = 'unknown';

const KNOWN_VERDICT_TOKENS: ReadonlySet<string> = new Set([
  'ok',
  'wrong-answer',
  'time-limit-exceeded',
  'memory-limit-exceeded',
  'runtime-error',
  'compilation-error',
  'presentation-error',
  'challenged',
  'skipped',
  'testing',
  'rejected',
  'partial',
  UNKNOWN_VERDICT_TOKEN,
]);

/** Codeforces verdict -> CSS token slug (`WRONG_ANSWER` -> `wrong-answer`). */
export function verdictTokenSlug(verdict: string): string {
  const slug = verdict.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return KNOWN_VERDICT_TOKENS.has(slug) ? slug : UNKNOWN_VERDICT_TOKEN;
}

const UNKNOWN_VERDICT_LABEL = 'Unknown';

const VERDICT_LABELS: ReadonlyMap<string, string> = new Map([
  ['OK', 'Accepted'],
  ['WRONG_ANSWER', 'Wrong answer'],
  ['TIME_LIMIT_EXCEEDED', 'Time limit exceeded'],
  ['MEMORY_LIMIT_EXCEEDED', 'Memory limit exceeded'],
  ['RUNTIME_ERROR', 'Runtime error'],
  ['COMPILATION_ERROR', 'Compilation error'],
  ['PRESENTATION_ERROR', 'Presentation error'],
  ['PARTIAL', 'Partial'],
  ['SKIPPED', 'Skipped'],
  ['TESTING', 'Testing'],
  ['CHALLENGED', 'Challenged'],
  ['REJECTED', 'Rejected'],
  ['UNKNOWN', UNKNOWN_VERDICT_LABEL],
]);

/** Codeforces verdict token -> human label (`WRONG_ANSWER` -> `Wrong answer`). */
export function verdictLabel(verdict: string): string {
  const token = verdict.trim().toUpperCase();
  if (token.length === 0) return UNKNOWN_VERDICT_LABEL;

  const known = VERDICT_LABELS.get(token);
  if (known !== undefined) return known;

  const phrase = token
    .toLowerCase()
    .split(/[_\s]+/)
    .filter((word) => word.length > 0)
    .join(' ');
  if (phrase.length === 0) return UNKNOWN_VERDICT_LABEL;

  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** Theme-aware colour for a submission verdict. */
export function getVerdictColor(verdict: string): string {
  return `rgb(var(--chart-verdict-${verdictTokenSlug(verdict)}))`;
}

/** Theme-aware colour for a submission verdict at a given alpha (0-1). */
export function getVerdictColorAlpha(verdict: string, alpha: number): string {
  return `rgb(var(--chart-verdict-${verdictTokenSlug(verdict)}) / ${alpha})`;
}

/** A categorical series colour from the theme-aware ramp. */
export function getSeriesColor(index: number): string {
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  const slot = ((safeIndex % CHART_SERIES_COUNT) + CHART_SERIES_COUNT) % CHART_SERIES_COUNT;
  return `rgb(var(--chart-series-${slot + 1}))`;
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/**
 * A deterministic colour per programming language, drawn from the categorical ramp.
 * The same language always gets the same slot, on every route and in every theme.
 */
export function getLanguageColor(language: string): string {
  return getSeriesColor(hashString(language) % CHART_SERIES_COUNT);
}
