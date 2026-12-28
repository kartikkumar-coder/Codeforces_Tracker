import { useState } from 'react';

const CASES = [
  { id: 'smallest', title: 'Smallest valid input', prompt: 'Find the smallest input allowed by the statement. Work out the expected output by hand.' },
  { id: 'boundary', title: 'Boundary or limit', prompt: 'Choose a value at a stated limit, or just on either side of a decision boundary. Check that the input is valid.' },
  { id: 'repeated', title: 'Repeated or equal values', prompt: 'If the statement allows equal values, try a case with duplicates. Check whether order matters.' },
  { id: 'shape', title: 'Unusual structure', prompt: 'If relevant, try a one-element sequence, a disconnected graph or another unusual structure allowed by the statement.' },
  { id: 'counterexample', title: 'Counterexample to your approach', prompt: 'Identify an assumption your algorithm makes. Construct a small valid input that could break it, then calculate the answer.' },
] as const;

/** A learner chooses a test goal and supplies the actual valid input and answer. */
export function TestCaseCoach({ onAddTest }: { onAddTest: () => void }) {
  const [selected, setSelected] = useState('');
  const choice = CASES.find(item => item.id === selected);
  return <details className="rounded-xl border border-[rgb(var(--card-border))] p-3 text-sm">
    <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Design a custom test</summary>
    <p className="mt-2 text-[rgb(var(--muted-foreground))]">Choose a test goal, then write an input and its expected output using the problem constraints.</p>
    <label className="mt-3 block font-medium">Test goal
      <select value={selected} onChange={event => setSelected(event.target.value)} className="input-field mt-1 block min-h-11 w-full">
        <option value="">Choose a goal</option>
        {CASES.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    {choice && <div className="mt-2 space-y-2">
      <p role="status">{choice.prompt}</p>
      <button type="button" className="min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 text-[rgb(var(--primary))] underline"
        onClick={() => { onAddTest(); setSelected(''); }}>Add blank custom test</button>
    </div>}
  </details>;
}
