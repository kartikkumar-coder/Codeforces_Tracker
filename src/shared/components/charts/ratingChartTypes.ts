import type { DeltaSource } from '@/shared/lib/ratingDeltas';

export interface RatingPoint {
  readonly label: string;
  readonly rating: number;
  readonly change: number;
  readonly date?: number;
  readonly changeSource?: DeltaSource;
}
