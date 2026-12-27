import { useState } from 'react';
import type { ReasoningCheck } from '@/features/practice/study/reasoning';

/** Use the authored chapter and reasoning checks for every remaining topic and level. */
export function GuidedReasoning({ example, check }: { example: readonly string[]; check: ReasoningCheck }) {
  const [steps, setSteps] = useState(1);
  const [answer, setAnswer] = useState('');
  return <section aria-label="Guided example" className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-4">
    <h6 className="font-semibold">Guided example</h6>
    <ol aria-live="polite" className="list-decimal space-y-1 pl-5">{example.slice(0, steps).map((step, index) => <li key={index}>{step}</li>)}</ol>
    <button type="button" className="min-h-11 font-medium text-[rgb(var(--primary))] underline"
      onClick={() => setSteps(n => n < example.length ? n + 1 : 1)}>{steps < example.length ? 'Show next step' : 'Restart example'}</button>
    <div className="space-y-2">
      <h6 className="font-semibold">Check your reasoning</h6>
      <p>{check.prompt}</p>
      <label className="block">Your reasoning (optional)
        <textarea value={answer} onChange={event => setAnswer(event.target.value)}
          className="mt-1 block w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] p-2" />
      </label>
      <details><summary className="cursor-pointer text-[rgb(var(--primary))]">Show a hint</summary><p>{check.hint}</p></details>
      <details><summary className="cursor-pointer text-[rgb(var(--primary))]">Show reasoning</summary><p>{check.explanation}</p></details>
    </div>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">Your notes stay in this open lesson and do not change judged mastery.</p>
  </section>;
}
