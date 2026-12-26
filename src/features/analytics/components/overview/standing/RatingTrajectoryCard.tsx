import { useMemo } from 'react';
import { RatingChart } from '@/shared/components/charts/RatingChart';
import { ratingHistoryToPoints } from '@/shared/components/charts/ratingChartModel';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import type { CFRatingChange } from '@/shared/types';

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
      ratingHistoryToPoints(ratingHistory),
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
