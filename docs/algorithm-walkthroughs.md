# Algorithm walkthroughs

The Practice study reader includes a walkthrough for every curriculum topic. Examples cover counting, exhaustive pair search, insertion sort, prefix sums, two pointers, binary search, interval scheduling, stacks and queues, subset backtracking, Euclid's algorithm, KMP, BFS, rooted subtree sizes, Dijkstra, disjoint sets, minimum coin change, bitmasks, Pascal's triangle, segment trees and merge sort. Each example shows the current state, the invariant and the reason for the next change. Learners can step in either direction, reset, choose a preset or run their own input. Optional prediction questions give immediate feedback without changing progress. There is no autoplay or network request.

## Input and interpretation

- Binary search finds the first index whose value is at least the target. The input must be sorted. The array length is returned when no such index exists.
- Prefix sums answer a half-open range `[left, right)`. Both endpoints may equal the array length. An empty range sums to zero.
- Two pointers find any pair of distinct indices in a sorted array whose values sum to the target. Duplicate values can occur at distinct indices.
- BFS visits vertices reachable from the selected start. Vertices are numbered from 1 and neighbors are processed in ascending order. Unreachable vertices remain unvisited.
- Dijkstra accepts up to seven vertices and twelve distinct undirected edges with integer weights from 0 to 20. Unknown distances indicate unreachable vertices.
- Coin change accepts one to six distinct coin values from 1 to 10 and a target from 0 to 20. Coins can be reused. An unreachable amount has no solution.
- Disjoint sets accept 1–8 vertices and up to 12 union operations. Repeated and self unions leave the components unchanged.
- Segment trees accept 1–8 values, a half-open query range and one point update. The trace shows the range sum before and after the update.
- Sorting uses insertion sort on 1–8 integers. String matching accepts lowercase text of up to 12 characters and a pattern of up to 6 characters.
- Euclid's algorithm accepts two integers from 0 to 99, with at least one nonzero. Interval scheduling accepts up to 8 half-open intervals with endpoints from 0 to 20.
- Counting uses digits from 0 to 9. Exhaustive pair search accepts 2–7 integers from −9 to 9. Stack and queue operations accept integers from −9 to 9 and `pop` for removal.
- Backtracking searches subsets of up to six positive integers. Tree examples require a connected tree with 1–8 vertices and a valid root.
- Bitmasks enumerate subsets of up to five elements. Combinations use 0 ≤ k ≤ n ≤ 8. Divide and conquer demonstrates merge sort on 1–8 integers.

The basic array examples accept up to 10 integers between −99 and 99. The BFS example accepts 1–8 vertices and up to 16 distinct undirected edges without self-loops. Invalid input leaves the previous trace intact. These small bounds keep the visual state readable and the trace inexpensive.

## Verification

Run the model and component tests with `npm.cmd run test:run -- src/features/practice/__tests__/walkthroughs.test.ts src/features/practice/__tests__/extra-walkthroughs.test.ts src/features/practice/__tests__/algorithm-walkthrough.test.tsx`. The model tests compare results with independent algorithms on deterministic fixtures and check coverage of the curriculum.

After `npm.cmd run build`, run `python scripts/review-algorithm-walkthroughs.py`. This requires Python Playwright and Chromium. Set `CHROME_PATH` to use an installed Chrome executable. The browser fixture uses a local static server, blocks external requests and API writes, and checks desktop and mobile keyboard operation with reduced motion enabled.
