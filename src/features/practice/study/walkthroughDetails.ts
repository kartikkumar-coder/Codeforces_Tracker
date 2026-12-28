import type { WalkthroughTopic } from '@/features/practice/study/walkthroughs';

/** Costs describe the underlying algorithm, excluding the teaching trace. */
export const WALKTHROUGH_DETAILS: Record<WalkthroughTopic, { name: string; time: string }> = {
  implementation: { name: 'Frequency counting', time: 'O(n) for n values' },
  'brute-force': { name: 'Exhaustive pair search', time: 'O(n²) for n values' },
  sorting: { name: 'Insertion sort', time: 'O(n²) worst case' },
  'prefix-sums': { name: 'Prefix sums', time: 'O(n) to build, O(1) per range query' },
  'two-pointers': { name: 'Two-pointer pair search', time: 'O(n) on a sorted array' },
  'binary-search': { name: 'Lower-bound binary search', time: 'O(log n) on a sorted array' },
  greedy: { name: 'Interval scheduling', time: 'O(n log n) including sorting' },
  'data-structures': { name: 'Stack and queue operations', time: 'O(1) per operation with suitable containers' },
  backtracking: { name: 'Subset sum backtracking', time: 'O(2ⁿ) search branches' },
  'number-theory': { name: 'Euclid’s algorithm', time: 'O(log(1 + min(a, b))) for positive inputs' },
  strings: { name: 'Knuth–Morris–Pratt string matching', time: 'O(n + m) for text length n and pattern length m' },
  graphs: { name: 'Breadth-first search', time: 'O(V + E) with adjacency lists' },
  trees: { name: 'Rooted subtree sizes', time: 'O(V + E) for a tree' },
  'shortest-paths': { name: 'Dijkstra’s algorithm', time: 'O(V² + E) with a linear minimum search' },
  dsu: { name: 'Disjoint sets', time: 'Amortized O(α(n)) per operation with compression and union by size, where α is the inverse Ackermann function' },
  dp: { name: 'Minimum coin change', time: 'O(amount × number of coins)' },
  bitmasks: { name: 'Subset enumeration', time: 'O(n × 2ⁿ) to list every subset' },
  combinatorics: { name: 'Pascal’s triangle', time: 'O(n²) to build all rows through n' },
  'segment-tree': { name: 'Range sums with a segment tree', time: 'O(n) build, O(log n) per query or update' },
  'divide-conquer': { name: 'Merge sort', time: 'O(n log n) for n values' },
};
