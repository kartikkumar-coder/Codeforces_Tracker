import { Calendar } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { DeltaChip } from '@/shared/components/stats/DeltaChip';
import type { CFRatingChange } from '@/shared/types';

export interface RecentContestsCardProps {
  readonly ratingHistory: readonly CFRatingChange[];
  readonly onViewContests: () => void;
}

function deltaTone(value: number): 'positive' | 'negative' | 'neutral' {
  if (value > 0) return 'positive';
  if (value < 0) return 'negative';
  return 'neutral';
}

/**
 * The last five rated contests, newest first. Every row names the contest, the
 * placement, the rating change (with a glyph, not a colour alone) and the rating
 * the contest left behind.
 */
export function RecentContestsCard({ ratingHistory, onViewContests }: RecentContestsCardProps) {
  const recentContests = ratingHistory.slice(-5).reverse();

  return (
    <Card variant="bordered" padding="lg">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Recent Contests</CardTitle>
        <Button variant="ghost" size="sm" onClick={onViewContests}>
          View All
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {recentContests.length === 0 ? (
          <div className="py-8 text-center text-[rgb(var(--muted-foreground))]">
            <Calendar className="mx-auto mb-4 h-12 w-12 opacity-30" aria-hidden="true" />
            <p>No contests yet</p>
          </div>
        ) : (
          recentContests.map((contest) => {
            const change = (contest.newRating ?? 0) - (contest.oldRating ?? 0);
            return (
              <div
                key={contest.contestId}
                title={contest.contestName}
                className="flex flex-col gap-3 rounded-lg border border-[rgb(var(--card-border))] p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="max-w-[320px] truncate text-sm font-medium text-[rgb(var(--foreground))] sm:max-w-[440px]">
                    {contest.contestName}
                  </p>
                  <p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">
                    Rank #{contest.rank.toLocaleString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <DeltaChip
                    value={change}
                    tone={deltaTone(change)}
                    suffix="rating"
                    label={contest.contestName}
                  />
                  <span className="font-mono tabular-nums text-sm font-semibold text-[rgb(var(--foreground))]">
                    {(contest.newRating ?? 0).toLocaleString()}
                  </span>
                  <span className="text-xs text-[rgb(var(--muted-foreground))]">rating</span>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
