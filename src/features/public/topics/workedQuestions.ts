/** Original worked questions for the standalone public lessons. */
export interface WorkedQuestion {
  topicId: string;
  question: string;
  setup: string;
  steps: readonly string[];
  complexity: string;
  limitation: string;
  check: string;
  answer: string;
  relatedTopicId: string;
  relatedReason: string;
}

export const WORKED_QUESTIONS: readonly WorkedQuestion[] = [
  {
    topicId: 'prefix-sums',
    question: 'How can I answer many range sums without scanning each range?',
    setup: 'Use the fixed zero-based array [4, -1, 3, 2]. Each query asks for the sum from l through r, including both endpoints.',
    steps: [
      'Start with P[0] = 0. Add each element once to get P = [0, 4, 3, 6, 8]. P[i] is the sum of the first i elements.',
      'For l = 1 and r = 3, subtract P[1] from P[4]. The result is 8 - 4 = 4, matching -1 + 3 + 2.',
      'For the single-element query l = r = 2, use P[3] - P[2] = 6 - 3 = 3. The extra slot keeps the same formula at the endpoints.',
    ],
    complexity: 'Build in O(n) time and space. Each query takes O(1) time.',
    limitation: 'If elements change, the stored prefixes can become stale. Rebuild them or use a data structure that supports updates.',
    check: 'What is the sum for l = 0 and r = 1?',
    answer: 'P[2] - P[0] = 3 - 0 = 3. Subtract the prefix before l, even when l is zero.',
    relatedTopicId: 'two-pointers',
    relatedReason: 'For a moving window, compare the pointer conditions with fixed range queries.',
  },
  {
    topicId: 'binary-search',
    question: 'How do I find the smallest feasible answer without a sorted array?',
    setup: 'Find the smallest integer x from 1 through 10 for which x squared is at least 30. The predicate changes from false to true once.',
    steps: [
      'Keep lo = 0, where the predicate is false, and hi = 10, where it is true. These are known boundaries.',
      'Test mid = 5. Its square is 25, so move lo to 5. Test mid = 7 next. Its square is 49, so move hi to 7.',
      'Test mid = 6. Its square is 36, so move hi to 6. The boundaries are now adjacent and the answer is 6.',
    ],
    complexity: 'The search takes O(log R) predicate checks for a range of R integers. Include the cost of each check.',
    limitation: 'Prove the predicate is monotone first. Check whether a feasible answer exists and use a numeric type wide enough for the midpoint and predicate.',
    check: 'If the threshold changes to 37, what is the smallest feasible x?',
    answer: 'It is 7. Six squared is 36, which is too small, and seven squared is 49.',
    relatedTopicId: 'sorting',
    relatedReason: 'A sorted array is another place where a monotone predicate can define a boundary.',
  },
  {
    topicId: 'graphs',
    question: 'Why should I mark a vertex visited when adding it to a BFS queue?',
    setup: 'Consider an undirected graph with edges 1-2, 1-3, 2-4 and 3-4. Vertex 5 is isolated. Start breadth-first search at 1.',
    steps: [
      'Mark 1 and enqueue it. Its distance is 0. Remove it, then mark and enqueue 2 and 3 at distance 1.',
      'Remove 2 and enqueue 4 at distance 2, marking it immediately. When processing 3, skip 4 because it is already marked.',
      'The queue empties with distances 0, 1, 1 and 2 for vertices 1 through 4. Vertex 5 remains unreachable from 1.',
    ],
    complexity: 'With adjacency lists, BFS takes O(V + E) time and O(V) extra space for the queue and visited information.',
    limitation: 'Marking only when removing a vertex can enqueue it repeatedly. BFS gives shortest edge counts for unweighted graphs.',
    check: 'What distance does vertex 5 receive in this search?',
    answer: 'It has no distance from 1 because it is unreachable. Start a separate search if the task asks for every connected component.',
    relatedTopicId: 'data-structures',
    relatedReason: 'Review how a first-in-first-out queue preserves BFS layers.',
  },
];
