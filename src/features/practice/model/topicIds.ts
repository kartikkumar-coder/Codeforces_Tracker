// Keep routing validation small so the full curriculum stays in the Practice chunk.
// The curriculum test checks this list against the published topics.
export const PRACTICE_TOPIC_IDS = [
  'implementation', 'brute-force', 'sorting', 'prefix-sums', 'two-pointers',
  'binary-search', 'greedy', 'data-structures', 'backtracking', 'number-theory',
  'strings', 'graphs', 'trees', 'shortest-paths', 'dsu', 'dp', 'bitmasks',
  'combinatorics', 'segment-tree', 'divide-conquer',
] as const;

export function isPracticeTopicId(value: unknown): value is typeof PRACTICE_TOPIC_IDS[number] {
  return typeof value === 'string' && (PRACTICE_TOPIC_IDS as readonly string[]).includes(value);
}
