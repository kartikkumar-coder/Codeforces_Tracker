import { getRatingColorAlpha, getRatingTier } from '@/shared/theme/palette';
import { cn } from '@/shared/lib/utils';
import { formatRating, RANKS } from '@/shared/types';

export interface RankLadderProps {
  readonly currentRating: number;
  readonly maxRating: number;
  readonly className?: string;
}

type RungState = 'conquered' | 'current' | 'locked';

interface Rung {
  readonly abbreviation: string;
  readonly name: string;
  readonly threshold: string;
  readonly state: RungState;
  readonly isMax: boolean;
  /** Background of the rung: opaque tier fill, a faint tint, or nothing. */
  readonly fill: string;
  /** Ink drawn on the rung. */
  readonly ink: string;
  /** Tier colour, used for the locked outline and the tier chip. */
  readonly tierColor: string;
}

/**
 * Ink drawn ON a tier fill. The dark theme's tier fills are bright and need dark ink;
 * the light theme darkens the fills and needs white ink. The token is defined for both.
 */
const RANK_INK = 'rgb(var(--rank-ink))';

function ascendingRanks() {
  return [...RANKS].sort((a, b) => a.minRating - b.minRating);
}

function stateFor(currentRating: number, minRating: number, maxRating: number): RungState {
  if (currentRating >= maxRating) return 'conquered';
  if (currentRating >= minRating) return 'current';
  return 'locked';
}

function buildRungs(currentRating: number, maxRating: number): readonly Rung[] {
  const ranks = ascendingRanks();
  return ranks.map((rank, index) => {
    const isTopTier = index === ranks.length - 1;
    const state = stateFor(currentRating, rank.minRating, rank.maxRating);
    const tier = getRatingTier(rank.minRating);
    const fill =
      state === 'current'
        ? tier.color
        : state === 'conquered'
          ? getRatingColorAlpha(rank.minRating, 0.25)
          : 'transparent';
    const ink =
      state === 'current'
        ? RANK_INK
        : state === 'conquered'
          ? 'rgb(var(--foreground))'
          : 'rgb(var(--muted-foreground))';
    return {
      abbreviation: rank.abbreviation,
      name: rank.name,
      threshold: `${formatRating(rank.minRating)}${isTopTier ? '+' : ''}`,
      state,
      isMax: maxRating > 0 && maxRating >= rank.minRating && maxRating <= rank.maxRating,
      fill,
      ink,
      tierColor: tier.color,
    };
  });
}

/**
 * The ladder: the Codeforces rank tiers in ascending order, with the tracked tier
 * marked, the personal best ghosted, and the distance to the next tier as the
 * headline number.
 */
export function RankLadder({ currentRating, maxRating, className }: RankLadderProps) {
  const rungs = buildRungs(currentRating, maxRating);
  const ranks = ascendingRanks();
  const nextTier = ranks.find((rank) => rank.minRating > currentRating) ?? null;
  const currentTier = getRatingTier(currentRating);
  const gap = nextTier ? nextTier.minRating - currentRating : 0;
  const tierFloor = ranks.find((rank) => rank.abbreviation === currentTier.abbreviation)?.minRating ?? 0;
  const progress = nextTier ? Math.max(0, Math.min(100, ((currentRating - tierFloor) / (nextTier.minRating - tierFloor)) * 100)) : 100;

  const summaryParts = [`Current tier ${currentTier.name} at ${formatRating(currentRating)}.`];
  if (nextTier) {
    summaryParts.push(`${gap} rating points to ${nextTier.name}.`);
  } else {
    summaryParts.push('Highest tier reached.');
  }
  if (maxRating > 0) {
    summaryParts.push(`Personal best ${formatRating(maxRating)}.`);
  }

  return (
    <div className={cn('rank-progress-panel', className)}>
      <div>
        <h3 className="mb-4 text-lg font-semibold text-[rgb(var(--foreground))]">Rank progress</h3>
        <div className="rank-current-label">
          <span style={{ backgroundColor: currentTier.color }} aria-hidden="true" />
          {currentTier.name}
        </div>
        <p className="text-sm text-[rgb(var(--muted-foreground))]">
          {nextTier ? 'Distance to next tier' : 'Current rating'}
        </p>
        <p className="mt-1 font-mono text-5xl font-bold tabular-nums text-[rgb(var(--foreground))]">
          {nextTier ? formatRating(gap) : formatRating(currentRating)}
        </p>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
          {nextTier ? 'rating points' : 'rating'}
        </p>
        <p className="mt-3 text-sm font-medium text-[rgb(var(--foreground))]">
          {nextTier ? `to ${nextTier.name}` : 'highest tier reached'}
        </p>
      </div>

      <div className="rank-progress-track" role="progressbar" aria-label="Progress to next rank" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <div className="rank-progress-meta">
        <span>Current <strong>{formatRating(currentRating)}</strong></span>
        {maxRating > 0 && <span>Personal best <strong>{formatRating(maxRating)}</strong></span>}
      </div>

      <details className="rank-progress-details">
      <summary>Explore rank ladder</summary>
      {/*
        The list stays in ascending tier order so it reads as a progression from
        Newbie upward; the reverse column puts the Newbie at the bottom of the
        ladder and the Legendary Grandmaster at the top.
      */}
      <ol
        aria-label="Codeforces rank ladder"
        className="mt-4 flex flex-col-reverse gap-2"
      >
        {rungs.map((rung) => (
          <li
            key={rung.abbreviation}
            data-tier={rung.abbreviation}
            data-state={rung.state}
            data-max={rung.isMax ? 'true' : undefined}
            aria-current={rung.state === 'current' ? 'true' : undefined}
            className={cn(
              'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 py-2',
              rung.state === 'current' && 'outline-2 outline-offset-2',
              rung.state === 'locked' && 'outline'
            )}
            style={{
              backgroundColor: rung.fill,
              color: rung.ink,
              outlineColor: rung.state === 'current' ? RANK_INK : rung.tierColor,
            }}
          >
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex h-8 w-12 items-center justify-center rounded-md border font-mono text-xs font-bold',
                rung.state === 'current' ? 'border-transparent' : 'border-current'
              )}
              style={rung.state === 'current' ? { backgroundColor: RANK_INK, color: rung.tierColor } : undefined}
            >
              {rung.abbreviation}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{rung.name}</span>
              <span className="block font-mono text-xs tabular-nums opacity-80">{rung.threshold}</span>
            </span>
            {rung.isMax ? (
              <span className="inline-flex items-center whitespace-nowrap rounded border-2 border-dashed border-current px-1.5 py-0.5 font-mono text-xs tabular-nums opacity-80">
                MAX {formatRating(maxRating)}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      </details>

      <p className="sr-only">{summaryParts.join(' ')}</p>
    </div>
  );
}
