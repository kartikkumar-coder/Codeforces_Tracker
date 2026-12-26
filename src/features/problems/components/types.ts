import type { CFProblem, CFSubmission } from '@/shared/types';

export interface ProblemRow {
  readonly key: string;
  readonly problem: CFProblem;
  readonly submissions: CFSubmission[];
  readonly accepted: number;
  readonly total: number;
  readonly acRate: number;
  readonly verdicts: Record<string, number>;
  readonly latestVerdict: string;
}

export type ProblemSortKey = 'rating' | 'submissions' | 'acRate' | 'name';

export interface ProblemSortConfig {
  readonly key: ProblemSortKey;
  readonly direction: 'asc' | 'desc';
}
