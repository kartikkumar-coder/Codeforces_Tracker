import { cn } from '@/shared/lib/utils';
import { getRankInfo, RANKS } from '@/shared/types';
import { rankChartVar } from '@/shared/components/rank/rankTokens';

export function RankProgressBar({
  rating,
  className,
  size = 'md'
}: {
  rating: number;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const rank = getRankInfo(rating);
  const nextRank = RANKS.find(r => r.minRating > rating);
  const progress = nextRank
    ? ((rating - rank.minRating) / (nextRank.minRating - rank.minRating)) * 100
    : 100;
  const rankChart = rankChartVar(rank.name);
  const nextRankColor = nextRank ? rankChartVar(nextRank.name) : rankChart;

  const heightStyles = {
    sm: 'h-1.5',
    md: 'h-2',
    lg: 'h-3',
  };

  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-[rgb(var(--foreground))]">
          {rank.name}
        </span>
        <span className="text-sm font-mono tabular-nums text-[rgb(var(--muted-foreground))]">
          {rating.toLocaleString()} / {nextRank?.minRating?.toLocaleString() || 'MAX'}
        </span>
      </div>
      <div
        className="relative"
        role="progressbar"
        aria-valuenow={rating}
        aria-valuemin={rank.minRating}
        aria-valuemax={nextRank?.minRating ?? rank.maxRating}
        aria-label={
          nextRank
            ? `Rating progress toward ${nextRank.name}`
            : `Rating in the highest tier, ${rank.name}`
        }
      >
        <div className={cn('bg-[rgb(var(--muted))] rounded-full overflow-hidden relative', heightStyles[size])}>
          <div
            className="h-full rounded-full transition-all duration-1500 ease-out"
            style={{
              width: `${Math.min(Math.max(progress, 0), 100)}%`,
              background: `linear-gradient(90deg, rgb(${rankChart}), rgb(${nextRankColor}))`,
              boxShadow: `0 0 15px rgb(${rankChart} / 0.5), 0 0 30px rgb(${rankChart} / 0.25)`,
              backgroundSize: '200% 200%',
            }}
          />
        </div>
        {nextRank && progress >= 100 && (
          <div className="absolute top-0 right-0 h-full w-full bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shine rounded-full" />
        )}
      </div>
      {nextRank && (
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-[rgb(var(--muted-foreground))]">
            {nextRank.minRating - rating} rating to {nextRank.abbreviation}
          </p>
          <span className="text-xs font-mono tabular-nums text-[rgb(var(--primary))]">
            {progress.toFixed(1)}%
          </span>
        </div>
      )}
    </div>
  );
}
