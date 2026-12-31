export interface TagResult {
  readonly tag: string;
  readonly solved: number;
  readonly attempted: number;
  readonly solveRate: number;
}

export const MIN_TAG_STUDY_SAMPLE = 5;

/** A conservative study prompt, not a diagnosis of ability. */
export function tagStudySuggestions(tags: readonly TagResult[]): TagResult[] {
  return tags.filter(({ solved, attempted }) => Number.isSafeInteger(solved) && Number.isSafeInteger(attempted)
    && solved >= 0 && solved <= attempted && attempted >= MIN_TAG_STUDY_SAMPLE && solved * 2 < attempted)
    .map(tag => ({ ...tag, solveRate: tag.solved / tag.attempted * 100 }))
    .sort((a, b) => a.solveRate - b.solveRate || b.attempted - a.attempted || a.tag.localeCompare(b.tag));
}
