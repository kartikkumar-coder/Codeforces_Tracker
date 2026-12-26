export const PRACTICE_GUIDES: Readonly<Record<string, { outline: string; cost: string }>> = {
  implementation: {
    outline: 'state = initial state\nfor each input item:\n    apply the stated rule to state\nreturn the requested result from state',
    cost: 'A single pass is O(n) when each update takes constant time.',
  },
  'brute-force': {
    outline: 'for i from 0 to n-1:\n    for j from i+1 to n-1:\n        if valid(i, j): record(i, j)',
    cost: 'This pair loop tests O(n²) candidates. Include the cost of valid().',
  },
  sorting: {
    outline: 'sort pairs (value, original index) by value\nfor each adjacent pair:\n    update the answer',
    cost: 'Comparison sorting usually takes O(n log n), followed by an O(n) scan.',
  },
  'prefix-sums': {
    outline: 'prefix[0] = 0\nfor i from 0 to n-1:\n    prefix[i+1] = prefix[i] + a[i]\nsum(l, r) = prefix[r+1] - prefix[l]',
    cost: 'Build in O(n) time and space. Each static range sum takes O(1).',
  },
  'two-pointers': {
    outline: 'left = 0; right = n-1\nwhile left < right:\n    if a[left] + a[right] < target: left += 1\n    else if the sum is too large: right -= 1\n    else: record the pair; stop',
    cost: 'The scan is O(n) after sorting because each pointer moves in one direction.',
  },
  'binary-search': {
    outline: 'lo = known false; hi = known true\nwhile hi - lo > 1:\n    mid = lo + (hi - lo) // 2\n    if predicate(mid): hi = mid\n    else: lo = mid\nreturn hi',
    cost: 'O(log R) predicate calls for a search interval of size R.',
  },
  greedy: {
    outline: 'sort intervals by finishing time\nend = before every interval\nfor each interval:\n    if interval.start >= end:\n        choose it; end = interval.finish',
    cost: 'The interval example takes O(n log n) for sorting and O(n) for the scan.',
  },
  'data-structures': {
    outline: 'stack = empty\nfor each bracket:\n    if opening: push it\n    else: check and pop the matching opening\nvalid only if the stack is empty',
    cost: 'A stack scan takes O(n) time and up to O(n) space.',
  },
  backtracking: {
    outline: 'search(state):\n    if complete: record state; return\n    for each valid choice:\n        apply choice\n        search(state)\n        undo choice',
    cost: 'The number of branches can grow exponentially. Bound it using the input limits.',
  },
  'number-theory': {
    outline: 'gcd(a, b):\n    while b != 0:\n        (a, b) = (b, a mod b)\n    return a',
    cost: 'Euclid’s algorithm uses O(log min(a,b)) remainder steps for positive inputs.',
  },
  strings: {
    outline: 'counts = empty map\nfor each character in first string: counts[character] += 1\nfor each character in second string: counts[character] -= 1\ncheck that every count is zero',
    cost: 'Frequency counting takes O(n+m) expected time with a hash map.',
  },
  graphs: {
    outline: 'queue = [start]; visited = {start}\nwhile queue is not empty:\n    v = pop front\n    for each neighbor u of v:\n        if u not visited: mark u; push u',
    cost: 'With adjacency lists, BFS takes O(vertices + edges) time.',
  },
  trees: {
    outline: 'root the tree and record parent and traversal order\nfor v in reverse traversal order:\n    size[v] = 1\n    for each child u of v: size[v] += size[u]',
    cost: 'A traversal and subtree accumulation take O(n) time and space.',
  },
  'shortest-paths': {
    outline: 'dist[start] = 0; push (0, start) into min-heap\nwhile heap is not empty:\n    (d, v) = pop minimum\n    if d != dist[v]: continue\n    for each edge (v, u, w):\n        if d+w < dist[u]: update dist[u]; push it',
    cost: 'Dijkstra with a binary heap takes O((V+E) log V) on a standard simple graph.',
  },
  dsu: {
    outline: 'find(v): follow parents to the root; compress the path\nunion(a, b):\n    a = find(a); b = find(b)\n    if a != b: attach smaller tree to larger tree',
    cost: 'With compression and union by size, operations take near-constant amortized time.',
  },
  dp: {
    outline: 'dp[0] = 0; all other states = infinity\nfor x from 1 to target:\n    for each coin c with c <= x:\n        dp[x] = min(dp[x], 1 + dp[x-c])',
    cost: 'The coin example takes O(target × number of coins) time and O(target) space.',
  },
  bitmasks: {
    outline: 'for mask from 0 to (1 << n)-1:\n    for i from 0 to n-1:\n        if mask AND (1 << i): process item i',
    cost: 'This scan takes O(n × 2ⁿ) time. Keep n small enough for the limit.',
  },
  combinatorics: {
    outline: 'choose(n, k):\n    answer = 1\n    for i from 1 to k:\n        answer = answer × (n-i+1) / i\n    return answer',
    cost: 'The exact integer formula uses O(k) arithmetic operations. Large values need careful arithmetic.',
  },
  'segment-tree': {
    outline: 'build leaves from the array\nmerge children into each parent\nupdate: change a leaf and recompute its ancestors\nquery: merge nodes covering the requested range',
    cost: 'Build in O(n) time. A point update or range query takes O(log n).',
  },
  'divide-conquer': {
    outline: 'solve(range):\n    if range has at most one item: return base result\n    split range into two smaller ranges\n    return combine(solve(left), solve(right))',
    cost: 'For merge sort, O(n) work per level over O(log n) levels gives O(n log n).',
  },
};
