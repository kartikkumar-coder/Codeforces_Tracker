import { getRatingTier } from '@/shared/theme/palette';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import { niceRatingDomain, truncateLabel } from '@/shared/components/charts/chartScales';
import type { ChartLegendItem } from '@/shared/components/charts/ChartLegend';
import type { RatingPoint } from '@/shared/components/charts/ratingChartTypes';
import type { CFRatingChange } from '@/shared/types';

export type MilestoneDirection = 'up' | 'down' | 'peak' | 'circle';

export interface RatingChartPoint {
  readonly axisKey: string;
  readonly rating: number;
  readonly change: number;
  readonly contestLabel: string;
  readonly axisLabel: string;
  readonly tierName: string;
  readonly tierAbbreviation: string;
  readonly tierColor: string;
}

export interface RatingModel {
  readonly points: readonly RatingChartPoint[];
  readonly axisLabels: ReadonlyMap<string, string>;
  readonly ratings: readonly number[];
  readonly domain: ReturnType<typeof niceRatingDomain>;
  readonly peakRating: number;
  readonly milestoneIndexes: ReadonlySet<number>;
  readonly legendItems: readonly ChartLegendItem[];
  readonly hasInvalidValue: boolean;
}

const MAX_IMPACT_MILESTONES = 5;

export function ratingHistoryToPoints(history: readonly CFRatingChange[]): RatingPoint[] {
  const deltas = computeContestDeltas(history);
  return history.map((entry, index) => ({
    label: entry.contestName,
    rating: entry.newRating,
    change: deltas[index]?.change ?? 0,
    date: entry.ratingUpdateTimeSeconds,
  }));
}

export function formatAxisLabel(dateSeconds: number): string {
  const date = new Date(dateSeconds * 1000);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  return `${month} '${String(date.getFullYear()).slice(2)}`;
}

function selectMilestones(
  points: readonly RatingChartPoint[],
  showMilestones: boolean
): ReadonlySet<number> {
  if (!showMilestones || points.length === 0) return new Set<number>();
  let peakIndex = 0;
  points.forEach((point, index) => {
    if (point.rating > points[peakIndex].rating) peakIndex = index;
  });
  const selected = new Set<number>([0, points.length - 1, peakIndex]);
  const byImpact = points
    .map((point, index) => ({ index, impact: Math.abs(point.change) }))
    .filter((entry) => entry.impact >= 50)
    .sort((a, b) => b.impact - a.impact);
  for (const entry of byImpact) {
    if (selected.size >= MAX_IMPACT_MILESTONES + 3) break;
    selected.add(entry.index);
  }
  return selected;
}

function buildLegendItems(): ChartLegendItem[] {
  return [
    { label: 'Gain 50+', color: 'rgb(var(--success))', shape: 'triangle-up' },
    { label: 'Drop 50+', color: 'rgb(var(--destructive))', shape: 'triangle-down' },
    { label: 'Peak', color: 'rgb(var(--chart-rank-lgm))', shape: 'star' },
    { label: 'Start', color: 'rgb(var(--muted-foreground))', shape: 'circle' },
  ];
}

export function buildRatingModel(
  data: readonly RatingPoint[],
  showMilestones: boolean
): RatingModel {
  const points: RatingChartPoint[] = data.map((point, index) => {
    const tier = getRatingTier(point.rating);
    return {
      axisKey: String(index),
      rating: point.rating,
      change: point.change,
      contestLabel: point.label,
      axisLabel:
        point.date !== undefined ? formatAxisLabel(point.date) : truncateLabel(point.label, 10),
      tierName: tier.name,
      tierAbbreviation: tier.abbreviation,
      tierColor: tier.color,
    };
  });

  const axisLabels = new Map(points.map((point) => [point.axisKey, point.axisLabel]));
  const ratings = points.map((point) => point.rating);
  const domain = niceRatingDomain(ratings);
  const peakRating = ratings.length > 0 ? Math.max(...ratings) : 0;

  return {
    points,
    axisLabels,
    ratings,
    domain,
    peakRating,
    milestoneIndexes: selectMilestones(points, showMilestones),
    legendItems: buildLegendItems(),
    hasInvalidValue: points.some((point) => !Number.isFinite(point.rating)),
  };
}
