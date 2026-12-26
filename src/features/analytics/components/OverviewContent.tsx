import { useMemo } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { Avatar } from '@/shared/components/ui/Avatar';
import { RecentContestsCard } from '@/features/analytics/components/overview/RecentContestsCard';
import { RankLadder } from '@/features/analytics/components/overview/RankLadder';
import { computeRatingInsights } from '@/features/analytics/model/ratingInsights';
import { buildStandingMetrics } from '@/features/analytics/model/overviewMetrics';
import { FamilyIndex } from '@/features/analytics/components/overview/standing/FamilyIndex';
import { IdentityStrip } from '@/features/analytics/components/overview/standing/IdentityStrip';
import { RatingInsightsGrid } from '@/features/analytics/components/overview/standing/RatingInsightsGrid';
import { RatingTrajectoryCard } from '@/features/analytics/components/overview/standing/RatingTrajectoryCard';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import type { CFProblemStats, CFRatingChange, CFUser } from '@/shared/types';

interface OverviewContentProps {
  user: CFUser;
  stats: CFProblemStats | null;
  ratingHistory: CFRatingChange[];
  ratingStatus?: 'loading' | 'ready' | 'error';
  onRetryRatingHistory?: () => void;
  onViewProblems: () => void;
  onViewContests: () => void;
}

/**
 * The Standing family: where this account stands. The ladder is the hero and
 * the only loud element; every panel below it is quiet so the data reads.
 */
export function OverviewContent({
  user,
  stats,
  ratingHistory,
  ratingStatus = 'ready',
  onRetryRatingHistory,
  onViewProblems,
  onViewContests,
}: OverviewContentProps) {
  const ratingArr = useMemo(
    () => (Array.isArray(ratingHistory) ? ratingHistory : []),
    [ratingHistory]
  );

  const insights = useMemo(() => computeRatingInsights(ratingArr), [ratingArr]);

  const standing = useMemo(
    () =>
      buildStandingMetrics({
        user,
        stats,
        insights,
        deltas: computeContestDeltas(ratingArr),
      }),
    [user, stats, insights, ratingArr]
  );

  const solveRatePercent =
    stats && stats.attemptedCount > 0
      ? (stats.solvedCount / stats.attemptedCount) * 100
      : 0;

  return (
    <div className="relative z-10 space-y-8">
      <section className="space-y-6">
        <header className="standing-header flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar src={user.avatar} name={user.handle} size="xl" shape="rounded" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[rgb(var(--muted-foreground))]">Codeforces profile</p>
              <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{user.handle}</h1>
              <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{user.rank.toLowerCase() !== 'unrated' ? `${user.rank} · Rating ${user.rating.toLocaleString()}` : 'Unrated'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={onViewProblems}>Browse Problems</Button>
            <Button variant="outline" size="sm" onClick={onViewContests}>View Contests</Button>
            <Button variant="outline" size="sm" onClick={() => window.open(`https://codeforces.com/profile/${user.handle}`, '_blank', 'noopener,noreferrer')}>Open on Codeforces</Button>
          </div>
        </header>
        <div className="standing-charts grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(18rem,1fr)]">
          {ratingStatus === 'ready' ? <RatingTrajectoryCard ratingHistory={ratingArr} /> : (
            <div role={ratingStatus === 'error' ? 'alert' : 'status'} className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-6 text-sm text-[rgb(var(--muted-foreground))]">
              {ratingStatus === 'error' ? 'Rating history could not be loaded.' : 'Loading rating history…'}
              {ratingStatus === 'error' && onRetryRatingHistory && <button type="button" className="ml-3 font-semibold text-[rgb(var(--primary-text))] underline" onClick={onRetryRatingHistory}>Retry</button>}
            </div>
          )}
          <div className="min-w-0">{user.rank.toLowerCase() !== 'unrated' ? <RankLadder currentRating={user.rating} maxRating={user.maxRating} /> : <p className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-6 text-sm text-[rgb(var(--muted-foreground))]">Rank progress appears after your first rated contest.</p>}</div>
        </div>
      </section>

      <IdentityStrip user={user} metrics={ratingStatus === 'ready' ? standing : standing.filter((metric) => metric.id === 'max-rating')} />

      {ratingStatus === 'ready' && <RatingInsightsGrid metrics={standing} />}

      {ratingStatus === 'ready' && <RecentContestsCard ratingHistory={ratingArr} onViewContests={onViewContests} />}

      {stats && (
        <FamilyIndex
          solveRate={solveRatePercent}
          currentStreak={stats.streakData?.currentStreak ?? 0}
          maxStreak={stats.streakData?.maxStreak ?? 0}
          ratedContests={ratingStatus === 'ready' ? insights.totalContests : null}
        />
      )}
    </div>
  );
}
