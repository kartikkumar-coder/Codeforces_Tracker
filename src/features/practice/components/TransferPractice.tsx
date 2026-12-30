import { useState } from 'react';
import { ADDITIONAL_TRANSFER_EXAMPLES, type TransferExample } from '@/features/practice/model/transferExamples';

const sequences: Record<string, TransferExample> = {
  ...ADDITIONAL_TRANSFER_EXAMPLES,
  implementation: {
    prompt: 'A counter starts at 2. Apply +3, −1, then +4. The first two steps leave 4. What does the last step produce?',
    options: ['3', '8', '9'], correct: 1,
    explanation: 'Add 4 to the current value 4. Each step must use the state left by the previous step.',
    transfer: 'After an independent problem, revisit a fresh simulation problem later. Explain which state changes and test the first and last operations.',
  },
  'prefix-sums': {
    prompt: 'The prefix totals for [4, −2, 7] are [0, 4, 2, 9]. What is the total for days 2 through 3?',
    options: ['9 − 4 = 5', '9 − 2 = 7', '4 + 9 = 13'], correct: 0,
    explanation: 'Subtract the total before day 2 from the total through day 3.',
    transfer: 'Later, test a range starting on day 1 and a single-day range. Explain why the zero prefix is needed.',
  },
  'binary-search': {
    prompt: 'Two machines take 2 and 3 seconds per part. For a target of 5 parts, how many parts exist at time 5?',
    options: ['3', '4', '5'], correct: 0,
    explanation: 'The machines produce floor(5/2) + floor(5/3) = 2 + 1 = 3 parts.',
    transfer: 'Later, explain why feasibility stays true as time increases and test the first feasible time.',
  },
  graphs: {
    prompt: 'Links join 1 to 2 and 2 to 3. Starting at 1, what is the distance to relay 3?',
    options: ['1', '2', '3'], correct: 1,
    explanation: 'The shortest route uses the two links 1–2 and 2–3.',
    transfer: 'Later, test a graph with a disconnected relay and explain why its distance remains −1.',
  },
  sorting: {
    prompt: 'Sort [3, 1, 3, 2] to find repeated values. The sorted sequence is [1, 2, 3, 3]. What should the next scan compare?',
    options: ['Only the endpoints', 'Each adjacent pair', 'Every original pair'], correct: 1,
    explanation: 'Equal values form a contiguous group after sorting, so adjacent comparisons detect a duplicate.',
    transfer: 'After an independent problem, revisit a fresh ordering problem later. Explain what sorting preserves and whether original indices are needed.',
  },
};

/** A small completion exercise bridges worked examples and independent solving. */
export function TransferPractice({ topicId, onPractice }: { topicId: string; onPractice: () => void }) {
  const sequence = sequences[topicId];
  const [answer, setAnswer] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  if (!sequence) return null;
  return <section aria-label="From example to independent practice" className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-4">
    <h6 className="font-semibold">From example to independent practice</h6>
    <p>Complete this partially worked example after reviewing the trace above.</p>
    <fieldset className="space-y-1" disabled={checked}>
      <legend>{sequence.prompt}</legend>
      {sequence.options.map((option, index) => <label key={option} className="flex min-h-10 items-center gap-2">
        <input type="radio" name={'transfer-' + topicId} checked={answer === index} onChange={() => setAnswer(index)} />{option}
      </label>)}
    </fieldset>
    {!checked ? <button type="button" disabled={answer === null} className="min-h-10 rounded-lg border px-3 text-[rgb(var(--primary))]" onClick={() => setChecked(true)}>Check example</button>
      : <><p role="status">{answer === sequence.correct ? 'Correct. ' : 'Review the step. '}{sequence.explanation}</p>
        {answer !== sequence.correct && <button type="button" className="underline" onClick={() => { setChecked(false); setAnswer(null); }}>Try again</button>}</>}
    <button type="button" className="min-h-10 rounded-lg border px-3 text-[rgb(var(--primary))]" onClick={onPractice}>Choose an independent problem</button>
    <details><summary className="cursor-pointer">Plan a later transfer check</summary><p>{sequence.transfer}</p></details>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">This exercise is a learning aid. It does not add a Codeforces verdict or mastery credit.</p>
  </section>;
}
