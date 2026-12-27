# Algorithm walkthroughs

The Practice study reader includes an interactive walkthrough for binary search, prefix sums, two pointers and graphs. The graph walkthrough demonstrates breadth-first search on an undirected, unweighted graph. Each example shows the current state, the invariant and the reason for the next change. Learners can step in either direction, reset, choose a preset or run their own input. There is no autoplay, network request or progress update.

## Input and interpretation

- Binary search finds the first index whose value is at least the target. The input must be sorted. The array length is returned when no such index exists.
- Prefix sums answer a half-open range `[left, right)`. Both endpoints may equal the array length. An empty range sums to zero.
- Two pointers find any pair of distinct indices in a sorted array whose values sum to the target. Duplicate values can occur at distinct indices.
- BFS visits vertices reachable from the selected start. Vertices are numbered from 1 and neighbors are processed in ascending order. Unreachable vertices remain unvisited.

Array inputs accept up to 10 integers between −99 and 99. Graphs accept 1–8 vertices and up to 16 distinct undirected edges without self-loops. Invalid input leaves the previous trace intact. These small bounds keep the visual state readable and the trace inexpensive.

## Verification

Run the model and component tests with `npm.cmd run test:run -- src/features/practice/__tests__/walkthroughs.test.ts src/features/practice/__tests__/algorithm-walkthrough.test.tsx`. The model tests compare results with independent algorithms on deterministic fixtures.

After `npm.cmd run build`, run `python scripts/review-algorithm-walkthroughs.py`. This requires Python Playwright and Chromium. Set `CHROME_PATH` to use an installed Chrome executable. The browser fixture uses a local static server, blocks external requests and API writes, and checks desktop and mobile keyboard operation with reduced motion enabled.
