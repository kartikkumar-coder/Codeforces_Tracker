import { useId, useState } from 'react';
import type { InteractiveLesson } from '@/features/practice/study/interactive';

/** Local, ungraded practice. Answers never change a learner's mastery or sync state. */
export function InteractiveStudy({ lesson }: { lesson: InteractiveLesson }) {
  const id = useId();
  const [visible, setVisible] = useState(1);
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  return <section aria-labelledby={id + '-title'} className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-4">
    <h6 id={id + '-title'} className="font-semibold">Interactive example</h6>
    <p className="font-medium">{lesson.title}</p>
    <ol aria-live="polite" className="list-decimal space-y-1 pl-5">
      {lesson.trace.slice(0, visible).map(step => <li key={step}>{step}</li>)}
    </ol>
    {visible < lesson.trace.length
      ? <button type="button" onClick={() => setVisible(n => Math.min(n + 1, lesson.trace.length))}
        className="min-h-11 font-medium text-[rgb(var(--primary))] underline">Show next step</button>
      : <button type="button" onClick={() => setVisible(1)}
        className="min-h-11 font-medium text-[rgb(var(--primary))] underline">Restart example</button>}
    <form className="space-y-2" onSubmit={event => { event.preventDefault(); if (choice !== null) setChecked(true); }}>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Try the concept check</legend>
        <p>{lesson.question}</p>
        {lesson.choices.map((option, index) => <label key={option.text} className="flex min-h-11 cursor-pointer items-center gap-2">
          <input type="radio" name={id + '-choice'} checked={choice === index}
            onChange={() => { setChoice(index); setChecked(false); }} />
          <span>{option.text}</span>
        </label>)}
      </fieldset>
      <button type="submit" disabled={choice === null} className="min-h-11 font-medium text-[rgb(var(--primary))] underline disabled:opacity-50">Check answer</button>
      {checked && choice !== null && <p role="status"><strong>{choice === lesson.answer ? 'Correct.' : 'Try again.'}</strong>{' '}{lesson.choices[choice].explanation}</p>}
    </form>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">This check is for practice and does not change judged mastery.</p>
  </section>;
}
