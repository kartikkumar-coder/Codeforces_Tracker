/** Independent diagnostic questions. Keep their IDs stable once learners have saved answers. */
export interface DiagnosticVariantItem {
  prompt: string;
  correct: string;
  alternatives: readonly [string, string];
  explanation: string;
}

function item(prompt: string, correct: string, a: string, b: string, explanation: string): DiagnosticVariantItem {
  return { prompt, correct, alternatives: [a, b], explanation };
}

/** These questions are separate from the spaced checkpoint forms. */
export const DIAGNOSTIC_PRACTICE_ITEMS: Readonly<Record<string, readonly [DiagnosticVariantItem, DiagnosticVariantItem]>> = {
  'brute-force': [
    item('A search tries every ordered pair of distinct values from 6 values. How many pairs does it try?', '30', '15', '36',
      'There are 6 choices for the first value and 5 for the second, giving 30 ordered pairs.'),
    item('A search checks 2^n subsets. If n grows from 10 to 12, how many times as many subsets are checked?', '4 times', '2 times', '12 times',
      'Each additional element doubles the choices. Two extra elements multiply the count by four.'),
  ],
  'prefix-sums': [
    item('For a = [4, −2, 6, 1], padded prefix sums are [0, 4, 2, 8, 9]. What is the sum of a[1..3] inclusive?', '5', '7', '9',
      'Subtract P[1] = 4 from P[4] = 9 to obtain 5.'),
    item('A padded prefix array for n elements has how many entries?', 'n + 1', 'n', '2n',
      'The initial zero represents the empty prefix, followed by one entry per element.'),
  ],
  'two-pointers': [
    item('In sorted [2, 3, 6, 9], the endpoints sum to 11. To find a pair summing to 8, which pointer should move first?', 'Move the right pointer left', 'Move the left pointer right', 'Move both pointers outward',
      'The sum is too large. Moving the right pointer left can reduce it.'),
    item('A window sum is used to find the longest segment with sum at most k. Which input condition makes shrinking on excess safe?', 'All values are nonnegative', 'All values are distinct', 'The values are sorted by index only',
      'With nonnegative values, extending cannot lower the sum and removing the left value cannot raise it.'),
  ],
  'binary-search': [
    item('In [1, 3, 3, 7, 9], what is the zero-based lower bound of 4?', '3', '2', '4',
      'The first value at least 4 is 7, at index 3.'),
    item('A lower-bound search over n sorted values finds no value at least x. What index can represent the insertion position?', 'n', 'n − 1', '0 in every case',
      'Insertion after the last element is position n in zero-based indexing.'),
  ],
  greedy: [
    item('You need the fewest coins for 8 using unlimited coins of values 1, 4, 5. Which choice disproves taking the largest coin first?', '4 + 4 uses fewer coins than 5 + 1 + 1 + 1', '5 + 1 + 1 + 1 uses fewer coins than 4 + 4', 'Both choices use two coins',
      'Largest-first uses four coins, while two 4s make the same total with two.'),
    item('To maximize the number of nonoverlapping intervals, why can an earliest-finishing compatible interval be chosen first?', 'It leaves at least as much time as any other first interval', 'It always has the greatest duration', 'It makes every later interval compatible',
      'Replacing the first interval of an optimal schedule with an earlier-finishing one preserves room for the rest.'),
  ],
  'data-structures': [
    item('A stack receives 4, then 9. After one pop, what remains on top?', '4', '9', 'The stack is empty',
      'The pop removes 9, the most recently inserted value.'),
    item('A queue contains A then B. You enqueue C and dequeue once. What is at the front now?', 'B', 'A', 'C',
      'Dequeuing removes A, leaving B ahead of C.'),
  ],
  backtracking: [
    item('A search builds all length-2 strings from {A, B}, allowing repeats. How many complete strings are there?', '4', '2', '3',
      'Each of two positions has two choices, giving AA, AB, BA and BB.'),
    item('A permutation search uses a shared list. After returning from a branch, why remove the last chosen value?', 'To restore state for sibling branches', 'To discard all completed solutions', 'To make every value permanently unavailable',
      'The next branch must start with the same partial choice it would have had before this branch.'),
  ],
  'number-theory': [
    item('What is gcd(48, 18)?', '6', '12', '3',
      'Euclid gives remainders 12, 6 and 0, so the greatest common divisor is 6.'),
    item('Modulo 8, which of these residues has a multiplicative inverse?', '3', '2', '4',
      'A residue is invertible when it is coprime to 8. Since 3 × 3 ≡ 1, 3 has an inverse.'),
  ],
  strings: [
    item('How many times does the substring "ab" occur in "ababab" when occurrences start at any index?', '3', '2', '4',
      'The matches start at indices 0, 2 and 4.'),
    item('Two strings are compared character by character for equality. What else must be checked?', 'Their lengths are equal', 'Their first characters differ', 'Both contain only distinct characters',
      'Equal shared prefixes are insufficient when one string has extra characters.'),
  ],
  graphs: [
    item('An undirected graph has edges 1–2 and 3–4 only. Which vertices are reachable from 1?', '1 and 2', '1, 2, 3 and 4', 'Only 1',
      'Traversal can follow the edge to 2 but cannot cross to the separate component.'),
    item('An undirected graph has edges 1–2, 2–3 and 3–1. What does a visited set help prevent in traversal?', 'Repeatedly visiting the cycle', 'The graph having any edges', 'Reaching vertex 3',
      'Marking discovered vertices prevents traversal from circling indefinitely.'),
  ],
  trees: [
    item('A rooted tree has edges 1–2, 1–3, 3–4 and root 1. What is the depth of vertex 4 in edges?', '2', '3', '1',
      'The path from 1 to 4 is 1–3–4, which has two edges.'),
    item('A tree has 10 vertices. If one edge is removed, how many connected components remain?', '2', '1', '3',
      'Every edge in a tree is a bridge, so removing one splits it into two components.'),
  ],
  'shortest-paths': [
    item('Edges from S to A and A to T cost 2 each. A direct edge S to T costs 7. What is the shortest distance from S to T?', '4', '7', '2',
      'The route through A costs 2 + 2 = 4, which is less than 7.'),
    item('A 0–1 weighted graph has only edge costs 0 and 1. In 0–1 BFS, where is a zero-cost relaxation added?', 'Front of the deque', 'Back of the deque', 'A sorted array of all vertices',
      'A zero-cost edge keeps the current distance, so it is processed before distance-increasing edges.'),
  ],
  dsu: [
    item('Initially each of 5 vertices is its own set. After successful unions of (1,2) and (2,3), how many sets remain?', '3', '2', '4',
      'Each union of different sets reduces the component count by one.'),
    item('If find(a) equals find(b), what does a union of a and b do to the number of components?', 'Leaves it unchanged', 'Reduces it by one', 'Increases it by one',
      'Both vertices already share a representative, so no components are merged.'),
  ],
  dp: [
    item('Let f(0)=1, f(1)=1 and f(n)=f(n−1)+f(n−2). What is f(4)?', '5', '4', '8',
      'The values f(2), f(3), f(4) are 2, 3 and 5.'),
    item('A recurrence uses only the previous two values. If only the final value is needed, what storage can suffice?', 'Two rolling values', 'Every input permutation', 'A full table is always required',
      'After computing the next value, the oldest value can be discarded if no later transition needs it.'),
  ],
  bitmasks: [
    item('What is 6 XOR 3 in decimal?', '5', '9', '7',
      'In binary, 110 XOR 011 is 101, which is 5.'),
    item('For a mask of 4 independent bits, how many distinct subsets can it represent?', '16', '8', '4',
      'Each of four bits has two states, so there are 2⁴ = 16 masks.'),
  ],
  combinatorics: [
    item('How many unordered pairs can be chosen from 6 distinct items?', '15', '30', '36',
      'There are 6 × 5 ordered choices, and each unordered pair is counted twice.'),
    item('A code has 2 letters from a 3-letter alphabet, allowing repeats. How many codes are possible?', '9', '6', '5',
      'Each position has three independent choices, giving 3 × 3 = 9.'),
  ],
  'segment-tree': [
    item('A range-min segment tree stores [7, 2, 5, 4]. What value is stored at the root?', '2', '4', '18',
      'The root covers the full range and stores its minimum.'),
    item('A balanced segment tree supports point updates. How many ancestors of an updated leaf need recomputing asymptotically?', 'O(log n)', 'O(n) always', 'O(n²)',
      'A balanced tree has logarithmic height, and only the leaf-to-root path changes.'),
  ],
  'divide-conquer': [
    item('A recursive algorithm splits n values into two halves until each part has one value. What is the depth for n = 8, counting edges?', '3', '4', '8',
      'The sizes are 8, 4, 2 and 1, giving three splits on a path.'),
    item('A divide-and-conquer algorithm solves two half-size subproblems and combines them in constant time. What is its total time?', 'O(n)', 'O(log n)', 'O(n log n)',
      'The recursion tree has O(n) nodes with constant work per node.'),
  ],
};
