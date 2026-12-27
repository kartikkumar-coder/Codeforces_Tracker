import type { MasteryLevel } from '@/features/practice/model/mastery';

export interface InteractiveLesson {
  title: string;
  trace: readonly string[];
  question: string;
  choices: readonly { text: string; explanation: string }[];
  answer: number;
}

function lesson(title: string, trace: string[], question: string, answer: number,
  choices: [string, string][]): InteractiveLesson {
  return { title, trace, question, answer, choices: choices.map(([text, explanation]) => ({ text, explanation })) };
}

/** Worked traces and checks are study aids. They never change judged mastery. */
export const INTERACTIVE_LESSONS: Readonly<Record<string, Partial<Record<MasteryLevel, InteractiveLesson>>>> = {
  implementation: {
    foundation: lesson('Trace a running balance', [
      'Start with balance 5. Apply transactions +3, −2, +4 in order.',
      'After the first transaction the balance is 8. After the second it is 6.',
      'The final transaction gives 10. The invariant is that balance equals the sum of the starting balance and processed transactions.',
    ], 'What is the balance after processing +3 and −2?', 1, [
      ['8', 'That is the balance after only the first transaction.'],
      ['6', 'The updates are 5 + 3 = 8, then 8 − 2 = 6.'],
      ['10', 'That includes the final +4 transaction.'],
    ]),
    developing: lesson('Handle events in the right order', [
      'A queue holds jobs until their expiry time. At time 5, job A expires and job B arrives.',
      'For lifetimes [start, end), remove A before processing arrivals.',
      'Add B. The queue now contains B. Processing arrivals first can produce a false capacity failure.',
    ], 'With capacity one, what happens at time 5 under half-open lifetimes?', 0, [
      ['Remove A, then add B', 'A is no longer active at its end time.'],
      ['Reject B before removing A', 'This tests capacity before applying the expiry rule.'],
      ['Keep both jobs', 'The queue would violate the capacity limit.'],
    ]),
  },
  'prefix-sums': {
    foundation: lesson('Read a range sum from prefixes', [
      'For [2, 5, 1, 4], let P[0] = 0 and P[i+1] = P[i] + a[i].',
      'The prefix array is [0, 2, 7, 8, 12].',
      'The inclusive range [1, 2] is P[3] − P[1] = 8 − 2 = 6.',
    ], 'Which expression gives the inclusive sum of indices 1 through 2?', 0, [
      ['P[3] − P[1]', 'Subtract the prefix before index 1 from the prefix through index 2.'],
      ['P[2] − P[1]', 'This includes only index 1.'],
      ['P[2] − P[0]', 'This includes indices 0 and 1.'],
    ]),
    developing: lesson('Count equal range sums', [
      'For [1, −1, 2], the prefixes are [0, 1, 0, 2]. Count subarrays with sum 2.',
      'At prefix 2, look for earlier prefix values equal to 2 − 2 = 0.',
      'There are two earlier zero prefixes. They yield [0, 2] and [2, 2] as inclusive index ranges.',
    ], 'How many earlier zero prefixes are available at the final prefix?', 1, [
      ['1', 'The initial zero and the zero after index 1 both count.'],
      ['2', 'Both earlier zero prefixes produce distinct nonempty subarrays.'],
      ['3', 'There are only two zero prefixes before the final position.'],
    ]),
  },
  'binary-search': {
    foundation: lesson('Find the first true position', [
      'For [1, 3, 3, 7], find the first value at least 3. Keep a half-open search interval [0, 4).',
      'Midpoint 2 has value 3, so keep [0, 2). Midpoint 1 also has value 3, so keep [0, 1).',
      'Index 0 has value 1. Move the left boundary to 1. The answer is index 1.',
    ], 'Why keep searching left after finding a 3?', 1, [
      ['Every value on the left is larger', 'The array is sorted in ascending order.'],
      ['An earlier value may also satisfy the condition', 'A lower bound must find the first qualifying index.'],
      ['The value 3 is invalid', 'The condition is at least 3, so 3 qualifies.'],
    ]),
    developing: lesson('Search an answer range', [
      'Find the smallest integer capacity that can carry 11 units in at most 3 trips.',
      'For identical trips, capacity 3 needs 4 trips, while capacity 4 needs 3.',
      'The predicate ceil(11 / capacity) ≤ 3 changes from false to true as capacity increases. Search for the first true capacity.',
    ], 'What property makes this binary search valid?', 0, [
      ['Feasibility stays true as capacity increases', 'The predicate is monotone over positive capacities.'],
      ['Every capacity divides 11', 'The trip count uses a ceiling, so divisibility is unnecessary.'],
      ['The answer must be 11', 'Capacity 4 already satisfies the limit.'],
    ]),
  },
  graphs: {
    foundation: lesson('Explore a graph with BFS', [
      'Use edges 1–2, 1–3, 2–4 and 3–4. Begin with queue [1] and mark 1 visited.',
      'Pop 1 and enqueue 2 and 3. Mark both when enqueued.',
      'Pop 2 and enqueue 4. When processing 3, skip 4 because it is already marked.',
    ], 'When should a vertex be marked visited in this BFS?', 2, [
      ['Only after every neighbor is processed', 'Other vertices could enqueue it again.'],
      ['Only when the queue is empty', 'That is too late to prevent duplicates.'],
      ['When it is enqueued', 'Marking on enqueue prevents duplicate queue entries.'],
    ]),
    developing: lesson('Find distances in an unweighted graph', [
      'For edges 1–2, 2–3, 1–4 and 4–3, set distance[1] = 0.',
      'BFS assigns distance 1 to vertices 2 and 4.',
      'The first discovery of 3 gives distance 2. Any later route has at least as many edges.',
    ], 'What is the shortest unweighted distance from 1 to 3?', 1, [
      ['1', 'There is no direct edge from 1 to 3.'],
      ['2', 'Both 1–2–3 and 1–4–3 have two edges.'],
      ['3', 'A path of two edges already exists.'],
    ]),
  },
  dp: {
    foundation: lesson('Build a small dynamic program', [
      'Find the minimum coins for amounts 0 through 4 using coins 1 and 3. Set dp[0] = 0.',
      'For each amount, try each coin that fits. The values for amounts 1 and 2 are 1 and 2.',
      'At amount 3, coin 3 gives 1. At amount 4, coin 1 plus dp[3] gives 2.',
    ], 'What is dp[3] with coins 1 and 3?', 0, [
      ['1', 'One coin of value 3 reaches the amount.'],
      ['3', 'Three coins of value 1 work, but are not minimal.'],
      ['0', 'Zero coins can only make amount 0.'],
    ]),
    developing: lesson('Choose a state and transition', [
      'Count ways to climb n stairs using steps of size 1 or 2. Let dp[i] count ways to reach stair i.',
      'The last step comes from i−1 or i−2, so dp[i] = dp[i−1] + dp[i−2]. Set dp[0] = 1 and dp[1] = 1.',
      'Then dp[2] = 2 and dp[3] = 3. Each path belongs to exactly one last-step group.',
    ], 'Why is dp[0] equal to 1?', 2, [
      ['There is one step to climb', 'No steps are needed to reach stair 0.'],
      ['It prevents integer overflow', 'The base case counts an empty sequence.'],
      ['The empty sequence is one valid way', 'This base case lets transitions count a first step correctly.'],
    ]),
  },
};
