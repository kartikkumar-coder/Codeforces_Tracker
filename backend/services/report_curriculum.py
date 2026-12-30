"""Original exercises for the private report's suggested weekly sessions."""
from typing import NamedTuple


class ReportExercise(NamedTuple):
    focus: str
    guided: str
    independent: str
    transfer: str
    check: str


EXERCISES: dict[str, ReportExercise] = {
    "implementation": ReportExercise(
        "loop boundaries and state updates", "Count adjacent changes in [3, 3, 1, 4, 4, 2].",
        "Simulate a counter that resets after every third event in [1, 1, 1, 1, 1].",
        "Process a stream of values without storing the entire input and count increases.",
        "Trace empty, single-item and repeated-value inputs and compare the counts."),
    "brute-force": ReportExercise(
        "enumerating distinct candidates", "Find all index pairs summing to 7 in [4, 1, 6, 3].",
        "Enumerate all contiguous ranges of [2, -1, 4] and find those summing to 3.",
        "Compare every pair of points in a small grid to find the closest pair.",
        "Count candidates and explain why each valid candidate is visited exactly once."),
    "sorting": ReportExercise(
        "ordering and adjacent comparisons", "Sort [9, 2, 6, 3] and find the closest adjacent values.",
        "Sort records by score then by name and preserve their original positions.",
        "Find the minimum difference between any two values when duplicates are allowed.",
        "Explain why a nonadjacent pair cannot improve on every adjacent difference."),
    "prefix-sums": ReportExercise(
        "prefix boundaries", "Build prefixes for [4, -1, 3, 2] and sum indices 1 through 3.",
        "Answer every inclusive range sum for [2, 0, -3, 5] using one prefix array.",
        "Count zero-sum ranges using prefix frequencies and compare with enumeration.",
        "Check the first and last positions against a direct sum."),
    "two-pointers": ReportExercise(
        "pointer movement conditions", "Find a pair summing to 8 in sorted [1, 2, 6, 9].",
        "Find the longest segment with sum at most 6 in [1, 2, 3, 1].",
        "Test whether a sliding window still works when negative values are allowed.",
        "State why each pointer move cannot discard a valid answer under the assumptions."),
    "binary-search": ReportExercise(
        "monotone boundaries", "Find the smallest x in 1 through 10 with x squared at least 30.",
        "Find the first value at least 5 in [1, 3, 5, 5, 8].",
        "Find the minimum daily capacity to ship [3, 2, 4, 1] in two days.",
        "Write the false and true boundaries and test the no-feasible-answer case."),
    "greedy": ReportExercise(
        "exchange arguments", "Select the most nonoverlapping half-open intervals from [0, 2), [1, 3), [2, 4).",
        "Schedule intervals by earliest finish and compare with exhaustive search on five intervals.",
        "Test a coin system [1, 3, 4] on amount 6 and find a counterexample to greedy.",
        "Explain the exchange step or provide a counterexample to the proposed rule."),
    "data-structures": ReportExercise(
        "stack and queue invariants", "Trace a stack while checking brackets in ([]).",
        "Use a queue to simulate tasks arriving in order A, B, C and remove two.",
        "Implement a minimum stack supporting push, pop and minimum queries.",
        "Check empty-container operations and explain the cost per operation."),
    "backtracking": ReportExercise(
        "choose, explore and undo", "Enumerate all subsets of [1, 2] using a decision tree.",
        "Enumerate permutations of [1, 2, 3] and count the leaves.",
        "Generate subsets summing to a target and prune only provably impossible branches.",
        "Verify that state is restored after each branch and no answer is repeated."),
    "number-theory": ReportExercise(
        "divisibility and Euclid's algorithm", "Trace gcd(48, 18) using remainders.",
        "Compute gcd and lcm for several positive pairs and verify their product.",
        "Count divisors of 36 by pairing factors and handle a perfect square once.",
        "Check the zero boundary for gcd and avoid double-counting square roots."),
    "strings": ReportExercise(
        "character frequencies and boundaries", "Count character frequencies in 'abaca' and find repeated characters.",
        "Check whether 'aabbaa' is a palindrome using two indices.",
        "Find the longest substring without repeated characters in 'abacdb'.",
        "Trace the indices on a repeated character and on an empty string."),
    "graphs": ReportExercise(
        "breadth-first traversal and visited state", "Trace BFS from 1 on edges 1-2, 1-3, 2-4, 3-4.",
        "Find all connected components of a graph with edges 1-2 and 3-4 and isolated vertex 5.",
        "Find the shortest unweighted distance from 1 to each vertex after adding a cycle.",
        "Record queue contents and distances, including an unreachable vertex."),
    "trees": ReportExercise(
        "parent and subtree relationships", "Compute depths in the rooted tree with edges 1-2, 1-3, 3-4.",
        "Compute subtree sizes for the same tree rooted at 3.",
        "Find the distance between two vertices using parent paths in a rooted tree.",
        "Check a single vertex and a chain, and state the chosen root."),
    "shortest-paths": ReportExercise(
        "distance relaxation", "Relax edges 1→2 (4), 1→3 (1), 3→2 (2) from vertex 1.",
        "Trace Dijkstra's queue on a graph with a stale distance entry.",
        "Compare Dijkstra and BFS when all edges have weight 1, then test a negative edge.",
        "Check unreachable vertices and explain why Dijkstra requires nonnegative weights."),
    "dsu": ReportExercise(
        "representatives and unions", "Union (1, 2), (3, 4), then (2, 3) and list components.",
        "Answer connectivity queries after each union on five vertices.",
        "Detect the first cycle in an undirected edge stream with disjoint sets.",
        "Verify repeated unions leave the component count unchanged."),
    "dp": ReportExercise(
        "states, transitions and base cases", "Count ways to climb four steps using steps of size 1 or 2.",
        "Compute minimum cost to reach the end of [2, 4, 1, 3] with jumps of 1 or 2.",
        "Count subsets reaching a target and compare the table with exhaustive search.",
        "Define each state and test the smallest valid input before filling the table."),
    "bitmasks": ReportExercise(
        "bit membership and subsets", "List the subsets represented by masks 0 through 7 for three items.",
        "Toggle and test membership of item 2 in a four-item mask.",
        "Enumerate submasks of 1011 in binary and count them.",
        "Verify the empty subset and ensure shifts use a sufficiently wide integer."),
    "combinatorics": ReportExercise(
        "counting disjoint choices", "Count ways to choose two of five distinct items.",
        "Count arrangements of three distinct items when one must come first.",
        "Count length-four binary strings with exactly two ones using two methods.",
        "Check for double-counting and compare against explicit enumeration."),
    "segment-tree": ReportExercise(
        "range aggregation and updates", "Build a sum tree for [2, 1, 3, 4] and query indices 1 through 3.",
        "Update index 2 to 5 and recompute the same range sum.",
        "Adapt the tree to range minima with point updates and test boundary ranges.",
        "Compare each query with a direct scan after every update."),
    "divide-conquer": ReportExercise(
        "recursive splitting and merging", "Trace merge sort on [4, 1, 3, 2].",
        "Count inversions while merging [3, 1, 2] and verify by enumeration.",
        "Compare balanced and unbalanced recursive splits for a range of input sizes.",
        "State the base case and verify that the merge preserves all input values."),
}

# Shown after the guided task. Calendar reminders omit these answers.
GUIDED_ANSWERS: dict[str, str] = {
    "implementation": "There are 3 changes, at zero-based indices 2, 3 and 5.",
    "brute-force": "The pairs are (0, 3) and (1, 2). Testing only j > i visits each pair once.",
    "sorting": "The sorted values are [2, 3, 6, 9]. The minimum difference is 1.",
    "prefix-sums": "The prefixes are [0, 4, 3, 6, 8]. The inclusive sum is P[4] - P[1] = 4.",
    "two-pointers": "The values 2 and 6 sum to 8. Start at both ends and move the right pointer from 9.",
    "binary-search": "The answer is 6. Five squared is 25 and six squared is 36.",
    "greedy": "Choose [0, 2) and [2, 4). Touching endpoints are allowed for half-open intervals.",
    "data-structures": "The brackets are balanced. The closing ] matches the latest opening [, then ) matches (.",
    "backtracking": "The four subsets are [], [1], [2] and [1, 2]. Each item has a take or skip branch.",
    "number-theory": "48 mod 18 = 12, 18 mod 12 = 6 and 12 mod 6 = 0. The gcd is 6.",
    "strings": "The counts are a: 3, b: 1 and c: 1. Only a repeats.",
    "graphs": "Distances from 1 are 0, 1, 1 and 2 for vertices 1 through 4. Mark 4 when enqueuing it.",
    "trees": "With root 1, depths of vertices 1 through 4 are 0, 1, 1 and 2.",
    "shortest-paths": "The distance to 3 is 1 and the distance to 2 improves from 4 to 3.",
    "dsu": "All four vertices end in one component. The representative depends on the union rule.",
    "dp": "There are 5 ways. With ways[0] = 1 and ways[1] = 1, each later value sums the previous two.",
    "bitmasks": "There are 8 masks. Mask 0 is empty and mask 7 contains all three items.",
    "combinatorics": "There are 5 × 4 / 2 = 10 unordered choices.",
    "segment-tree": "The inclusive sum of indices 1 through 3 is 1 + 3 + 4 = 8.",
    "divide-conquer": "Sort [4, 1] and [3, 2] into [1, 4] and [2, 3], then merge into [1, 2, 3, 4].",
}
