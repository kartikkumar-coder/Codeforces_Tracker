export interface RatingPoint {
  readonly label: string;
  readonly rating: number;
  readonly change: number;
  readonly date?: number;
}
