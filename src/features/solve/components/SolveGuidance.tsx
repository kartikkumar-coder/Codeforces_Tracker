import { useState } from 'react';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { guidanceSteps, problemGuidance, reflectionNote, saveReflectionHandoff } from '@/features/solve/model/solveGuidance';
import type { SolveTarget } from '@/app/navigation';

const button = 'min-h-10 rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';

interface Props {
  target: SolveTarget;
  name: string;
  accountId: string | null;
  handle: string;
  onBack: () => void;
}

/** Hints are chosen by the learner and revealed one at a time. */
export function SolveGuidance({ target, name, accountId, handle, onBack }: Props) {
  const [topic, setTopic] = useState(() => PRACTICE_TOPICS.some(item => item.id === target.topicId) ? target.topicId! : '');
  const [revealed, setRevealed] = useState(0);
  const [problemRevealed, setProblemRevealed] = useState(0);
  const [note, setNote] = useState('');
  const [invariant, setInvariant] = useState('');
  const [edgeCase, setEdgeCase] = useState('');
  const [error, setError] = useState('');
  const steps = guidanceSteps(topic);
  const prompts = problemGuidance(target);
  const journalNote = reflectionNote(note, invariant, edgeCase);

  const openJournal = () => {
    if (!saveReflectionHandoff(accountId, handle, { topicId: topic,
      problem: { contestId: target.contestId, index: target.index, name: name.slice(0, 200) }, note: journalNote })) {
      setError('Reflection could not be handed off. Check browser storage or finish the pending reflection in Practice first.');
      return;
    }
    onBack();
  };

  return <section aria-label="Guided solving" className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5">
    <h2 className="text-lg font-semibold text-[rgb(var(--foreground))]">Guided solving</h2>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Try the problem first. Choose a technique to explore its prompts if it seems relevant.</p>
    {target.topicId === topic && topic && <p className="text-sm">Technique selected from your Practice lesson. You can change it below.</p>}
    {prompts.length > 0 && <div className="space-y-2">
      <p className="text-sm font-medium">Problem prompts</p>
      {problemRevealed > 0 && <ol className="ml-5 list-decimal space-y-2 text-sm" aria-label="Revealed problem prompts">
        {prompts.slice(0, problemRevealed).map((prompt, index) => <li key={index}>{prompt}</li>)}
      </ol>}
      <div className="flex flex-wrap gap-2">
        {problemRevealed < prompts.length && <button type="button" className={button} onClick={() => setProblemRevealed(n => n + 1)}>
          {problemRevealed ? 'Reveal next problem prompt' : 'Reveal first problem prompt'}
        </button>}
        {problemRevealed > 0 && <button type="button" className={button} onClick={() => setProblemRevealed(0)}>Hide problem prompts</button>}
      </div>
    </div>}
    <label className="block text-sm">Technique to explore
      <select className="input-field mt-1 block min-h-10 w-full" value={topic} onChange={event => {
        setTopic(event.target.value); setRevealed(0); setError('');
      }}>
        <option value="">Choose a technique</option>
        {PRACTICE_TOPICS.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    {steps.length > 0 && <>
      {revealed > 0 && <ol className="ml-5 list-decimal space-y-2 text-sm" aria-label="Revealed prompts">
        {steps.slice(0, revealed).map((step, index) => <li key={index}>{step}</li>)}
      </ol>}
      <div className="flex flex-wrap gap-2">
        {revealed < steps.length && <button className={button} type="button" onClick={() => setRevealed(n => n + 1)}>
          {revealed ? 'Reveal next prompt' : 'Reveal first prompt'}
        </button>}
        {revealed > 0 && <button className={button} type="button" onClick={() => setRevealed(0)}>Hide prompts</button>}
      </div>
    </>}
    <details className="rounded-lg border border-[rgb(var(--card-border))] p-3">
      <summary className="cursor-pointer text-sm font-medium">Reflect on this problem</summary>
      <p className="mt-2 text-sm text-[rgb(var(--muted-foreground))]">What did you try, and what would you change next time? Choose a topic above to open a journal draft in Practice.</p>
      <label className="mt-2 block text-sm">Reflection
        <textarea className="input-field mt-1 block min-h-24 w-full" maxLength={2000} value={note} onChange={event => setNote(event.target.value)} />
      </label>
      <label className="mt-2 block text-sm">Key invariant (optional)
        <textarea className="input-field mt-2 block min-h-16 w-full" maxLength={500} value={invariant} onChange={event => setInvariant(event.target.value)} />
      </label>
      <label className="mt-2 block text-sm">Edge case (optional)
        <textarea className="input-field mt-2 block min-h-16 w-full" maxLength={500} value={edgeCase} onChange={event => setEdgeCase(event.target.value)} />
      </label>
      <p className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">What remains true during the solution? Which boundary input would you test? The journal draft is created only when you choose to open it.</p>
      {journalNote.length > 2000 && <p role="status" className="mt-2 text-sm">The combined note is over 2,000 characters. Shorten it before opening the journal.</p>}
      <button className={button + ' mt-2'} type="button" disabled={!topic || !journalNote.trim() || journalNote.length > 2000} onClick={openJournal}>Open in mistake journal</button>
      {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
    </details>
  </section>;
}
