import type { RunnableLabTopic } from '@/features/practice/model/studyLab';

interface LabGuidance { constraints: string; hint: string; time: string }

/** Bounds match the reference implementations and keep browser exercises tractable. */
export const LAB_GUIDANCE: Record<RunnableLabTopic, LabGuidance> = {
  implementation: {
    constraints: '0 ≤ n ≤ 200,000. Times and amounts are integers from 0 to 10^9. Kind is R or D.',
    hint: 'Sort events by time and put resets before deposits at the same time. Track the current balance.',
    time: 'O(n log n)',
  },
  'brute-force': {
    constraints: '0 ≤ n ≤ 36. Each value and W are integers from −10^9 to 10^9.',
    hint: 'Split the positions into two halves. Enumerate each half, then search the sorted sums of one half.',
    time: 'O(n · 2^(n/2))',
  },
  sorting: {
    constraints: '0 ≤ n ≤ 200,000. Each value is an integer from −10^9 to 10^9.',
    hint: 'During a merge, a smaller right-hand value forms an inversion with every remaining left-hand value.',
    time: 'O(n log n)',
  },
  'prefix-sums': {
    constraints: '1 ≤ n ≤ 200,000, 0 ≤ q ≤ 200,000. Values and additions are integers from −10^9 to 10^9. Each range satisfies 0 ≤ l ≤ r ≤ n.',
    hint: 'Record each range addition at its two boundaries. A prefix sum reconstructs the total addition at each index.',
    time: 'O(n + q)',
  },
  'two-pointers': {
    constraints: '0 ≤ n ≤ 200,000. Each value is an integer from 0 to 10^9. 0 ≤ K ≤ 10^15.',
    hint: 'Because values are nonnegative, move the left boundary forward whenever the sum exceeds K.',
    time: 'O(n)',
  },
  'binary-search': {
    constraints: '1 ≤ n ≤ 200,000, 1 ≤ D ≤ 200,000. Each weight is an integer from 1 to 10^9.',
    hint: 'For a fixed capacity, greedily fill each day. Feasibility is monotone as capacity increases.',
    time: 'O(n log(sum of weights))',
  },
  greedy: {
    constraints: '0 ≤ n ≤ 200,000. Endpoints are integers from 0 to 10^9, with start < end.',
    hint: 'Choose the meeting that finishes earliest among those compatible with the previous choice.',
    time: 'O(n log n)',
  },
  'data-structures': {
    constraints: '1 ≤ k ≤ n ≤ 200,000. Each value is an integer from −10^9 to 10^9.',
    hint: 'Keep candidate indices in a deque. Remove expired indices and values dominated by the new value.',
    time: 'O(n)',
  },
  backtracking: {
    constraints: '0 ≤ n ≤ 100, 0 ≤ S ≤ 10,000. Each value is an integer from 0 to 10,000.',
    hint: 'At each position, try skipping or taking it. Cache results by position and remaining sum.',
    time: 'O(n · S) with memoization',
  },
  'number-theory': {
    constraints: '−10^9 ≤ a ≤ 10^9, 2 ≤ m ≤ 10^9.',
    hint: 'The extended Euclidean algorithm finds coefficients of a and m. An inverse exists exactly when their gcd is 1.',
    time: 'O(log m)',
  },
  strings: {
    constraints: 'Text and pattern each contain 1 to 200,000 lowercase English letters.',
    hint: 'Build the pattern’s prefix table so a mismatch can reuse the longest known matching prefix.',
    time: 'O(text length + pattern length)',
  },
  graphs: {
    constraints: '1 ≤ n ≤ 200,000, 0 ≤ m ≤ 200,000. Vertices are in [1,n]. Parallel edges and self-loops are allowed.',
    hint: 'Count incoming edges, then repeatedly remove a zero-indegree vertex. Unprocessed vertices indicate a cycle.',
    time: 'O(n + m)',
  },
  trees: {
    constraints: '1 ≤ n ≤ 200,000, 0 ≤ q ≤ 200,000. The edges form a tree. All vertices are in [1,n].',
    hint: 'Root the tree at 1 and precompute ancestors at powers of two. Lift the deeper vertex before comparing ancestors.',
    time: 'O((n + q) log n)',
  },
  'shortest-paths': {
    constraints: '1 ≤ n ≤ 1,000, 0 ≤ m ≤ 5,000. Vertices and s are in [1,n]. Edge weights are integers from −10^9 to 10^9.',
    hint: 'Relax all edges repeatedly. After n−1 rounds, further improvements identify vertices reachable from a negative cycle.',
    time: 'O(n · m + n + m)',
  },
  dsu: {
    constraints: '1 ≤ n ≤ 200,000, 0 ≤ q ≤ 200,000. Vertices are in [1,n], IDs in [1,10^9]. Each ID is added once and removed at most once.',
    hint: 'Place each edge’s active interval in a segment tree over time. Use a rollback union-find while traversing it.',
    time: 'O(n + q log q log n)',
  },
  dp: {
    constraints: '1 ≤ n ≤ 200. Each pile weight is an integer from 1 to 10^9.',
    hint: 'Let dp[l][r] be the minimum cost to merge the interval. Try the final split and add the interval sum.',
    time: 'O(n³)',
  },
  bitmasks: {
    constraints: '0 ≤ n ≤ 16. Each f value is an integer from −10^9 to 10^9.',
    hint: 'For each bit, add the value of the mask without that bit to masks containing it.',
    time: 'O(n · 2^n)',
  },
  combinatorics: {
    constraints: '0 ≤ N ≤ 10^12, 1 ≤ k ≤ 16. Each divisor is an integer from 1 to 10^12.',
    hint: 'Use inclusion-exclusion over nonempty subsets. Count multiples of each subset’s least common multiple.',
    time: 'O(2^k log N)',
  },
  'segment-tree': {
    constraints: '1 ≤ n ≤ 200,000, 0 ≤ q ≤ 200,000. Values and additions are integers from −10^4 to 10^4. Ranges satisfy 0 ≤ l ≤ r ≤ n.',
    hint: 'Store each segment’s sum and a pending addition. Push the addition to children before visiting part of a segment.',
    time: 'O(n + q log n)',
  },
  'divide-conquer': {
    constraints: '2 ≤ n ≤ 200,000. Each coordinate is an integer from −10^9 to 10^9. Distinct input positions may have equal coordinates.',
    hint: 'Solve each half, then compare nearby points in the strip around the split. Keep the strip ordered by y.',
    time: 'O(n log n)',
  },
};
