import type { TransferTopic } from '@/features/practice/model/transferTask';

export interface TransferExample {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  transfer: string;
}

type AdditionalTopic = Exclude<TransferTopic, 'implementation' | 'sorting' | 'prefix-sums' | 'binary-search' | 'graphs'>;

/** Short completion steps before the independent problem and delayed coding task. */
export const ADDITIONAL_TRANSFER_EXAMPLES: Record<AdditionalTopic, TransferExample> = {
  'brute-force': {
    prompt: 'For [2, 4, 5] and target 7, the pairs (2,4) and (2,5) have been checked. Which pair remains?',
    options: ['(4,5)', '(5,2)', '(2,2)'], correct: 0,
    explanation: 'The remaining distinct index pair is (4,5). Using i < j visits each unordered pair once.',
    transfer: 'Later, explain how you avoided counting a pair twice.',
  },
  'two-pointers': {
    prompt: 'A window contains costs [2,1,4] with budget 5. Removing the first cost leaves 5. What should happen next?',
    options: ['Remove another cost', 'Record length 2 and extend right', 'Reset the window'], correct: 1,
    explanation: 'The window [1,4] is now valid. Record its length before extending the right boundary.',
    transfer: 'Later, test a zero-cost stretch and explain why nonnegative costs matter.',
  },
  greedy: {
    prompt: 'Bookings [0,3), [1,2), [2,4) are available. After choosing [1,2), which can follow?',
    options: ['[0,3)', '[2,4)', 'Neither'], correct: 1,
    explanation: 'The next booking may start at time 2, when the first ends.',
    transfer: 'Later, explain why choosing the earliest finish leaves room for later bookings.',
  },
  'data-structures': {
    prompt: 'After reading ([ in the bracket scan, what must the next closing bracket be?',
    options: [')', ']', '}'], correct: 1,
    explanation: 'The most recent unmatched opening bracket is [, so the next closing bracket must be ].',
    transfer: 'Later, test a mismatch and explain which stack entry detects it.',
  },
  backtracking: {
    prompt: 'For values [0,2] and target 2, the branch taking 2 works. What does the choice for 0 change?',
    options: ['It creates two distinct subsets', 'It changes the sum to 3', 'It can be ignored'], correct: 0,
    explanation: 'Including or excluding the zero gives distinct index subsets with the same sum.',
    transfer: 'Later, check the empty subset and explain when pruning is valid.',
  },
  'number-theory': {
    prompt: 'The Euclidean step changes (18,12) to (12,6). What is the next pair?',
    options: ['(6,0)', '(12,0)', '(18,6)'], correct: 0,
    explanation: 'The next remainder is 12 mod 6 = 0, so the gcd is 6.',
    transfer: 'Later, test equal inputs and explain why the remainder preserves the gcd.',
  },
  strings: {
    prompt: 'The strings abca and abda match at positions 1 and 2. Their third characters differ. What is the prefix length?',
    options: ['1', '2', '3'], correct: 1,
    explanation: 'The common prefix ends immediately before the first mismatch.',
    transfer: 'Later, test when one string is a prefix of the other.',
  },
  trees: {
    prompt: 'A root has two children with subtree sizes 3 and 2. What is the root subtree size?',
    options: ['5', '6', '7'], correct: 1,
    explanation: 'Add both child sizes and the root itself, giving 1 + 3 + 2 = 6.',
    transfer: 'Later, test a chain and explain why children must be processed first.',
  },
  'shortest-paths': {
    prompt: 'The best known distance to vertex 3 is 9. A path through vertex 2 costs 2 + 3. What distance should be stored?',
    options: ['9', '5', '11'], correct: 1,
    explanation: 'Relaxation replaces 9 with the shorter route cost 5.',
    transfer: 'Later, test a zero-cost edge and explain the nonnegative-weight requirement.',
  },
  dsu: {
    prompt: 'After joining 1 with 2 and 3 with 4, join 2 with 3. Are 1 and 4 connected?',
    options: ['YES', 'NO', 'Only if joined directly'], correct: 0,
    explanation: 'Union combines entire groups, so all four vertices now share a representative.',
    transfer: 'Later, test a repeated union and explain why it changes nothing.',
  },
  dp: {
    prompt: 'With tokens {1,3}, dp[3] is 1. To make 4, which transition uses the fewest tokens?',
    options: ['dp[3] + 1', 'dp[1] + 3', 'dp[0] + 1'], correct: 0,
    explanation: 'A token of value 1 extends the best solution for 3, giving two tokens.',
    transfer: 'Later, test an unreachable target and explain the base case.',
  },
  bitmasks: {
    prompt: 'Two packages have masks 001 and 100. What is their combined bitwise OR?',
    options: ['101', '000', '111'], correct: 0,
    explanation: 'OR sets a bit when either package supplies that feature.',
    transfer: 'Later, test a package with mask zero and explain how it affects subset counts.',
  },
  combinatorics: {
    prompt: 'To choose 2 of 4 people, split into committees that include the fourth person and those that do not. What is the count?',
    options: ['3 + 3 = 6', '4 + 2 = 6', '3 × 3 = 9'], correct: 0,
    explanation: 'Choose one of the first three if the fourth is included, or two of the first three otherwise.',
    transfer: 'Later, test k = 0 and explain why the empty committee counts once.',
  },
  'segment-tree': {
    prompt: 'The array [2,1,4] has sum 7. Assign 5 to position 2. What is the new total?',
    options: ['11', '12', '8'], correct: 0,
    explanation: 'A point assignment replaces 1 with 5, so the total increases by 4.',
    transfer: 'Later, test a single-position query after an update.',
  },
  'divide-conquer': {
    prompt: 'Merge sorted halves [2,4] and [1,3]. When 1 is taken before 2, how many cross inversions are added?',
    options: ['1', '2', '3'], correct: 1,
    explanation: 'Both remaining left values, 2 and 4, exceed 1.',
    transfer: 'Later, test equal values and explain why they do not count as inversions.',
  },
};
