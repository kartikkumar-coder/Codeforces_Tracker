import { useMemo } from 'react';
import { RatingChart } from '@/components/charts/RatingChart';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import type { CFRatingChange } from '@/types';

export interface RatingTrajectoryCardProps {
  readonly ratingHistory: readonly CFRatingChange[];
  readonly title?: string;
  readonly description?: string;
}

/**
 * The rating line as the chart reads it: one point per rated contest, with the
 * change measured against the previous entry in the history.
 */
export function RatingTrajectoryCard({
  ratingHistory,
  title,
  description,
}: RatingTrajectoryCardProps) {
  const data = useMemo(
    () =>
      ratingHistory.map((entry, index) => ({
        label: entry.contestName,
        rating: entry.newRating,
        change: index > 0 ? entry.newRating - ratingHistory[index - 1].newRating : 0,
        date: entry.ratingUpdateTimeSeconds,
      })),
    [ratingHistory]
  );

  return (
    <Card variant="bordered" padding="lg">
      <CardHeader>
        <CardTitle>{title ?? 'Rating trajectory'}</CardTitle>
      </CardHeader>
      <CardContent>
        <RatingChart
          data={data}
          height={300}
          {...(title !== undefined ? { title } : {})}
          {...(description !== undefined ? { description } : {})}
        />
      </CardContent>
    </Card>
  );
}
