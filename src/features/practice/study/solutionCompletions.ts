export interface SolutionCompletion {
  readonly title: string;
  readonly task: string;
  readonly outline: readonly [string, string];
  readonly choices: readonly { readonly id: string; readonly code: string; readonly feedback: string }[];
  readonly answer: string;
  readonly hints: readonly [string, string, string];
  readonly boundary: string;
}

/** Short, language-neutral exercises for the first study stage. */
export const SOLUTION_COMPLETIONS: Readonly<Record<string, SolutionCompletion>> = {
  implementation: {
    title: 'Complete a running total',
    task: 'Sum only the positive values in a list. Complete the missing update in this outline.',
    outline: ['total ← 0\nfor each x in values:\n    if x > 0:', 'return total'],
    choices: [
      { id: 'add', code: 'total ← total + x', feedback: 'Add each positive value to the total already accumulated.' },
      { id: 'replace', code: 'total ← x', feedback: 'Replacing the total loses earlier positive values.' },
      { id: 'count', code: 'total ← total + 1', feedback: 'This counts positive values instead of summing them.' },
    ],
    answer: 'add',
    hints: ['The task asks for a sum, so identify what each positive value contributes.',
      'After each iteration, total should equal the sum of positive values seen so far.',
      'For [2, 5], the total should change from 0 to 2 to 7.'],
    boundary: 'An empty list returns 0. For [−2, 0, 3, 4], the result is 7.',
  },
  'binary-search': {
    title: 'Complete a lower-bound search',
    task: 'Find the first index whose value is at least the target in a sorted list. Return the length if none exists.',
    outline: ['lo ← 0; hi ← length(values)\nwhile lo < hi:\n    mid ← floor((lo + hi) / 2)\n    if values[mid] ≥ target:',
      '    else:\n        lo ← mid + 1\nreturn lo'],
    choices: [
      { id: 'keep-mid', code: 'hi ← mid', feedback: 'Keep mid as a possible first qualifying index and search to its left.' },
      { id: 'skip-mid', code: 'hi ← mid − 1', feedback: 'This can discard a qualifying midpoint or an earlier answer.' },
      { id: 'advance', code: 'lo ← mid + 1', feedback: 'This discards a qualifying midpoint and everything to its left.' },
    ],
    answer: 'keep-mid',
    hints: ['The search interval is half-open, with hi excluded.',
      'When mid qualifies, it may be the first qualifying index. Keep it in the candidate range.',
      'For [1, 3, 3, 7] and target 3, the answer is index 1.'],
    boundary: 'An empty list returns 0. If every value is below the target, the result is the list length.',
  },
};
