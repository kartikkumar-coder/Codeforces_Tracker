import { useState } from 'react';

const sequences: Record<string, { prompt: string; options: string[]; correct: number; explanation: string; transfer: string }> = {
  implementation: {
    prompt: 'A counter starts at 2. Apply +3, −1, then +4. The first two steps leave 4. What does the last step produce?',
    options: ['3', '8', '9'], correct: 1,
    explanation: 'Add 4 to the current value 4. Each step must use the state left by the previous step.',
    transfer: 'After an independent problem, revisit a fresh simulation problem later. Explain which state changes and test the first and last operations.',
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
