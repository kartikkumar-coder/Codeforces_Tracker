import { SkeletonStatCard, SkeletonChart, SkeletonCard } from '@/shared/components/ui/Skeleton';
import type { CFUser, CFProblemStats, CFRatingChange } from '@/shared/types';
import { OverviewContent } from '@/features/analytics/components/OverviewContent';

interface OverviewProps {
  user: CFUser | null;
  stats: CFProblemStats | null;
  ratingHistory: CFRatingChange[];
  ratingStatus?: 'loading' | 'ready' | 'error';
  onRetryRatingHistory?: () => void;
  onViewProblems: () => void;
  onViewContests: () => void;
}

export function Overview({ user, stats, ratingHistory, ratingStatus = 'ready', onRetryRatingHistory, onViewProblems, onViewContests }: OverviewProps) {
  if (!user) {
    return (
      <div className="space-y-6 animate-in stagger-1">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <SkeletonStatCard key={i} delay={i * 50} />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonChart key="rating" height={300} delay={100} />
          <SkeletonCard key="rank" hasImage={false} hasHeader lines={3} delay={150} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <SkeletonCard key="heatmap" hasImage={false} hasHeader lines={4} delay={200} />
          <SkeletonCard key="recent" hasImage={false} hasHeader lines={5} delay={250} />
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonCard key="problems" hasImage={false} hasHeader lines={6} delay={300} />
          <SkeletonCard key="distribution" hasImage={false} hasHeader lines={4} delay={350} />
          <SkeletonCard key="actions" hasImage={false} hasHeader lines={5} delay={400} />
        </div>
      </div>
    );
  }

  return (
    <OverviewContent
      user={user}
      stats={stats}
      ratingHistory={ratingHistory}
      ratingStatus={ratingStatus}
      {...(onRetryRatingHistory ? { onRetryRatingHistory } : {})}
      onViewProblems={onViewProblems}
      onViewContests={onViewContests}
    />
  );
}
