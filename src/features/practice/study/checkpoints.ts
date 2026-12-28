export interface CheckpointItem {
  prompt: string;
  correct: string;
  alternatives: readonly [string, string];
  explanation: string;
}

function item(prompt: string, correct: string, a: string, b: string, explanation: string): CheckpointItem {
  return { prompt, correct, alternatives: [a, b], explanation };
}

/** Application and boundary questions written for the local topic checkpoint. */
export const CHECKPOINT_ITEMS: Readonly<Record<string, readonly [CheckpointItem, CheckpointItem]>> = {
  implementation: [
    item('A counter starts at 2. Apply +3, −4, +1 in order. What is the final value?', '2', '4', '6',
      'The state changes from 2 to 5 to 1 to 2. Trace each operation in order.'),
    item('A task uses one-based positions 1 through n. Which zero-based index corresponds to position n?', 'n − 1', 'n', 'n + 1',
      'Subtract one when converting a one-based position to a zero-based index.'),
  ],
  'brute-force': [
    item('An algorithm checks every unordered pair among 5 values. How many checks does it make?', '10', '20', '25',
      'There are 5 × 4 / 2 distinct unordered pairs. Counting both orders doubles the work.'),
    item('A full subset search visits 2^n subsets. What happens when n increases by 3?', 'The count grows by a factor of 8', 'The count grows by 3', 'The count doubles',
      'Each extra element doubles the number of subsets, so three extra elements multiply it by eight.'),
  ],
  sorting: [
    item('You need the original positions of equal values after sorting. What should each item carry?', 'Its value and original index', 'Only its value', 'Only its sorted position',
      'Sorting changes positions. Keeping the original index preserves the mapping back to the input.'),
    item('After sorting [4, 1, 4, 2, 1], where can equal values be found?', 'In adjacent groups', 'Only at the two ends', 'At alternating positions',
      'Sorting places equal values together, so scanning consecutive groups finds duplicates.'),
  ],
  'prefix-sums': [
    item('For a = [3, 2, 5], P = [0, 3, 5, 10]. What is the inclusive sum a[1..2]?', '7', '5', '10',
      'For an inclusive range use P[r+1] − P[l], giving 10 − 3 = 7.'),
    item('One array value changes after building a plain prefix array. What happens to later prefixes?', 'They must reflect the change', 'They remain correct automatically', 'Only P[0] changes',
      'Every prefix containing the updated element changes. Rebuild or use a suitable dynamic structure.'),
  ],
  'two-pointers': [
    item('In sorted [1, 3, 4, 8], the endpoint sum 1 + 8 exceeds target 7. Which move can reduce it?', 'Move the right pointer left', 'Move the left pointer right', 'Move both pointers right',
      'Keeping 8 and increasing the left value cannot reduce the sum. Discard the right endpoint.'),
    item('Why can a sum-based shrinking window fail with negative numbers?', 'Removing an element can increase the sum', 'Negative values cannot appear in arrays', 'Every shorter window has a smaller sum',
      'Removing a negative number increases the sum. Prove monotonicity before discarding windows.'),
  ],
  'binary-search': [
    item('For [1, 2, 2, 5], what is the zero-based lower bound of 2?', '1', '2', '3',
      'Lower bound is the first index whose value is at least the target.'),
    item('A feasibility predicate is true, false, true as the answer increases. Can a first-true binary search discard halves safely?', 'No, it is not monotone', 'Yes, because it has true values', 'Yes, if the midpoint is true',
      'Binary search needs a single boundary. A nonmonotone predicate can hide an earlier valid answer.'),
  ],
  greedy: [
    item('To maximize the number of nonoverlapping intervals, which compatible interval is the usual safe choice?', 'The earliest finishing one', 'The longest one', 'The latest starting one',
      'An earliest finish leaves at least as much room for subsequent intervals. An exchange argument proves the choice.'),
    item('A greedy rule succeeds on three examples. What is still needed to establish correctness?', 'A proof or a counterexample search followed by proof', 'Nothing, examples prove it', 'A faster implementation',
      'Examples can reveal errors but cannot establish a general rule. Seek an invariant or exchange argument.'),
  ],
  'data-structures': [
    item('A stack receives A, then B, then C. Which item does the next pop return?', 'C', 'A', 'B',
      'A stack removes the most recently inserted item first.'),
    item('A queue is empty. What must you check before reading its front?', 'Whether an item exists', 'Whether its last item is largest', 'Whether it was sorted',
      'Reading the front of an empty queue is invalid in common implementations. Handle the empty case first.'),
  ],
  backtracking: [
    item('A recursive subset search has added x to a mutable list. What should it do after exploring that branch?', 'Remove x before exploring the next branch', 'Leave x in every branch', 'Delete every earlier choice',
      'Undoing the last choice restores the state expected by sibling branches.'),
    item('A partial path already exceeds a hard length limit and can only grow. What may you do?', 'Prune the branch', 'Accept it as a solution', 'Explore every extension to make it shorter',
      'No extension can satisfy the limit, so the branch can be discarded safely.'),
  ],
  'number-theory': [
    item('Using Euclid’s algorithm, what is gcd(18, 12)?', '6', '3', '12',
      'Replace (18,12) with (12,6), then (6,0). The last nonzero value is 6.'),
    item('For positive a and b, which expression computes lcm while reducing intermediate overflow risk?', '(a / gcd(a,b)) × b', 'a × b × gcd(a,b)', 'a + b − gcd(a,b)',
      'Divide by the gcd before multiplying. The final result must still fit the chosen integer type.'),
  ],
  strings: [
    item('How can you check whether two lowercase strings are anagrams in linear time?', 'Compare character counts', 'Compare only their lengths', 'Compare only their first characters',
      'Equal lengths are necessary but insufficient. Matching counts for every character establishes an anagram.'),
    item('When checking a palindrome with endpoints, what should happen after a matching pair?', 'Move both endpoints inward', 'Move only the left endpoint forever', 'Sort the string',
      'The matched pair is settled. Move inward until the pointers meet or a mismatch appears.'),
  ],
  graphs: [
    item('In BFS on an unweighted graph, when should a newly discovered vertex be marked visited?', 'When it is enqueued', 'Only after the queue empties', 'Every time it is examined',
      'Marking on enqueue prevents several neighbors from adding the same vertex repeatedly.'),
    item('A graph may have disconnected components. How do you visit every vertex?', 'Start a traversal from each still-unvisited vertex', 'Start once from vertex 1 only', 'Visit only vertices with two edges',
      'A traversal reaches only its connected component. Restart from each unvisited vertex.'),
  ],
  trees: [
    item('A connected tree has 7 vertices. How many edges does it have?', '6', '7', '14',
      'A tree with n vertices has n − 1 edges.'),
    item('When traversing an undirected tree from a root, which neighbor should a child skip?', 'Its parent', 'Every smaller-numbered vertex', 'Every leaf',
      'Skipping the parent avoids immediately traversing the same edge backward.'),
  ],
  'shortest-paths': [
    item('All edge weights are 1. Which traversal finds the minimum number of edges from a source?', 'BFS', 'Any DFS ordering', 'A sort of vertex labels',
      'BFS explores vertices in increasing edge distance in an unweighted graph.'),
    item('A graph has negative edge weights. Is standard Dijkstra always correct?', 'No', 'Yes, for every graph', 'Yes, if vertices are numbered',
      'A negative edge can improve a distance after it was settled. Use a method suited to the weight constraints.'),
  ],
  dsu: [
    item('Union joins sets containing a and b. What should be joined?', 'Their representatives', 'Only a and b without their sets', 'Their edge weights',
      'Find the representatives first and link the roots, ideally by size or rank.'),
    item('What does path compression change during find(x)?', 'Visited nodes point toward the representative', 'Every set becomes a singleton', 'The represented partition changes',
      'Compression shortens paths while preserving which elements belong to each set.'),
  ],
  dp: [
    item('For coin values 1 and 3, what is the minimum number of coins for amount 4?', '2', '3', '4',
      'Use 3 + 1. The transition considers each possible final coin.'),
    item('A DP state omits information needed to decide valid transitions. What should you do?', 'Add the necessary information to the state', 'Always reuse the incomplete state', 'Remove the base case',
      'A state must capture enough of the past to determine future choices and combine subproblems correctly.'),
  ],
  bitmasks: [
    item('For mask 0101 in binary, is bit 2 set, using zero-based bit positions?', 'Yes', 'No', 'Only if bit 0 is clear',
      'Bit 2 has value 4. The bitwise AND of 0101 and 0100 is nonzero.'),
    item('Which operation clears bit i without changing other bits?', 'mask & ~(1 << i)', 'mask | (1 << i)', 'mask ^ (1 << i) in every case',
      'AND with the complemented single-bit mask clears that bit. XOR would toggle it.'),
  ],
  combinatorics: [
    item('How many ways can you choose 2 distinct items from 5, ignoring order?', '10', '20', '25',
      'The 5 × 4 ordered choices count each pair twice, so divide by 2.'),
    item('How many arrangements of 3 distinct objects exist?', '6', '3', '9',
      'There are 3 choices for the first position, then 2, then 1.'),
  ],
  'segment-tree': [
    item('A sum segment tree covers [2, 5, 1, 4]. What sum is stored at its root?', '12', '8', '4',
      'The root combines the sums of both halves and therefore covers the entire array.'),
    item('After a point update, which nodes need recomputing?', 'The leaf and its ancestors', 'Every leaf', 'Only unrelated sibling nodes',
      'Only intervals containing the updated point can change, giving logarithmically many nodes.'),
  ],
  'divide-conquer': [
    item('Merge sorted halves [1, 4] and [2, 3]. What is the result?', '[1, 2, 3, 4]', '[1, 4, 2, 3]', '[2, 3, 1, 4]',
      'Repeatedly take the smaller front element, then append the remainder.'),
    item('A recurrence is T(n) = 2T(n/2) + O(n). What is its standard time bound?', 'O(n log n)', 'O(n²)', 'O(log n)',
      'Each level does O(n) total work and there are O(log n) levels.'),
  ],
};
