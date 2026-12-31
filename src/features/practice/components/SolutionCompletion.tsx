import { useId, useState } from 'react';
import type { SolutionCompletion as Completion } from '@/features/practice/study/solutionCompletions';

export function SolutionCompletion({ exercise }: { exercise: Completion }) {
  const group = useId();
  const [choice, setChoice] = useState('');
  const [checked, setChecked] = useState(false);
  const [hintCount, setHintCount] = useState(0);
  const selected = exercise.choices.find(item => item.id === choice);
  return <section aria-label="Complete the solution" className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-4">
    <h6 className="font-semibold">Complete the solution · {exercise.title}</h6>
    <p>{exercise.task}</p>
    <pre tabIndex={0} aria-label="Incomplete pseudocode"
      className="overflow-x-auto rounded-lg bg-[rgb(var(--background))] p-3 text-xs leading-6 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
      <code>{exercise.outline[0] + '\n        [missing update]\n' + exercise.outline[1]}</code>
    </pre>
    <fieldset className="space-y-2">
      <legend className="font-medium">Choose the missing update</legend>
      {exercise.choices.map(item => <label key={item.id} className="flex min-h-11 items-center gap-3">
        <input type="radio" name={group} value={item.id} checked={choice === item.id}
          onChange={() => { setChoice(item.id); setChecked(false); }} />
        <code>{item.code}</code>
      </label>)}
    </fieldset>
    <button type="button" disabled={!selected} onClick={() => setChecked(true)}
      className="min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 font-medium disabled:opacity-50">Check update</button>
    {checked && selected && <p role="status">{choice === exercise.answer ? 'Correct. ' : 'Try again. '}{selected.feedback}</p>}
    <button type="button" disabled={hintCount >= exercise.hints.length} onClick={() => setHintCount(n => n + 1)}
      className="min-h-11 px-2 font-medium text-[rgb(var(--primary))] underline disabled:opacity-50">
      {hintCount ? 'Show next completion hint' : 'Show a completion hint'}
    </button>
    {hintCount > 0 && <ol className="list-decimal space-y-1 pl-5" aria-live="polite">
      {exercise.hints.slice(0, hintCount).map(hint => <li key={hint}>{hint}</li>)}
    </ol>}
    <details><summary className="cursor-pointer font-medium text-[rgb(var(--primary))]">Review the answer and boundaries</summary>
      <p>{exercise.choices.find(item => item.id === exercise.answer)?.feedback}</p>
      <p>{exercise.boundary}</p>
    </details>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">This practice check does not change your judged progress.</p>
  </section>;
}
