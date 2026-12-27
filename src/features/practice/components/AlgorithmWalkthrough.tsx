import { useId, useMemo, useState } from 'react';
import {
  buildWalkthrough, draftFromInput, parseWalkthroughDraft, WALKTHROUGH_PRESETS,
  type CellTone, type WalkthroughDraft, type WalkthroughInput, type WalkthroughTopic,
} from '@/features/practice/study/walkthroughs';

const toneLabels: Record<CellTone, string> = { current: 'Current', kept: 'Active', done: 'Recorded', muted: 'Inactive' };
const toneStyles: Record<CellTone, string> = {
  current: 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/15',
  kept: 'border-[rgb(var(--primary))]/50 bg-[rgb(var(--primary))]/5',
  done: 'border-[rgb(var(--success))]/60 bg-[rgb(var(--success))]/10',
  muted: 'border-[rgb(var(--card-border))] bg-[rgb(var(--background))]',
};
const fieldClass = 'min-h-11 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';
const buttonClass = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 font-medium text-[rgb(var(--primary))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--primary))] aria-disabled:opacity-45';

function describeInput(input: WalkthroughInput): string {
  if (input.kind === 'graphs') return `Vertices 1–${input.vertices}; start ${input.start}; edges ${input.edges.map(([a, b]) => `${a}–${b}`).join(', ') || 'none'}.`;
  const values = `[${input.values.join(', ')}]`;
  return input.kind === 'prefix-sums' ? `${values}; query [${input.left}, ${input.right}).` : `${values}; target ${input.target}.`;
}

export function AlgorithmWalkthrough({ topic }: { topic: WalkthroughTopic }) {
  const id = useId();
  const presets = WALKTHROUGH_PRESETS[topic];
  const [preset, setPreset] = useState('0');
  const [input, setInput] = useState<WalkthroughInput>(presets[0].input);
  const [draft, setDraft] = useState<WalkthroughDraft>(() => draftFromInput(presets[0].input));
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const trace = useMemo(() => buildWalkthrough(input), [input]);
  const current = trace.steps[step];
  const last = trace.steps.length - 1;

  const choosePreset = (value: string) => {
    const selected = presets[Number(value)];
    if (!selected) return;
    setPreset(value); setInput(selected.input); setDraft(draftFromInput(selected.input)); setStep(0); setError(null);
  };
  const edit = (field: keyof WalkthroughDraft, value: string) => {
    setDraft(previous => ({ ...previous, [field]: value }));
    setError(null);
  };
  const field = (name: keyof WalkthroughDraft, label: string, hint?: string) => <div key={name}>
    <label className="block font-medium" htmlFor={`${id}-${name}`}>{label}</label>
    <input id={`${id}-${name}`} className={fieldClass + ' mt-1'} value={draft[name]} maxLength={200} onChange={event => edit(name, event.target.value)}
      aria-describedby={hint ? `${id}-${name}-hint` : undefined} />
    {hint && <span id={`${id}-${name}-hint`} className="block text-xs text-[rgb(var(--muted-foreground))]">{hint}</span>}
  </div>;
  return <section aria-labelledby={id + '-title'} className="space-y-4 rounded-lg border border-[rgb(var(--card-border))] p-4">
    <div>
      <h6 id={id + '-title'} className="text-base font-semibold">Algorithm walkthrough</h6>
      <p className="text-[rgb(var(--muted-foreground))]">Move through the algorithm one step at a time. Your progress and mastery stay unchanged.</p>
    </div>
    <label className="block max-w-md font-medium">Example
      <select className={fieldClass + ' mt-1'} value={preset} onChange={event => choosePreset(event.target.value)}>
        {presets.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}
        <option value="custom" disabled>Custom input</option>
      </select>
    </label>
    <details className="rounded-lg border border-[rgb(var(--card-border))] p-3">
      <summary className="cursor-pointer font-medium text-[rgb(var(--primary))]">Try your own input</summary>
      <form className="mt-3 space-y-3" onSubmit={event => {
        event.preventDefault();
        const parsed = parseWalkthroughDraft(topic, draft);
        if (!parsed.input) { setError(parsed.error); return; }
        setInput(parsed.input); setPreset('custom'); setStep(0); setError(null);
      }}>
        {topic === 'graphs' ? <>
          {field('vertices', 'Number of vertices', 'Use 1 to 8 vertices, numbered from 1.')}
          {field('edges', 'Undirected edges', 'Up to 16 distinct edges, such as 1-2, 2-3. Leave blank for no edges.')}
          {field('start', 'Start vertex')}
        </> : <>
          {field('values', 'Array values', topic === 'prefix-sums' ? 'Up to 10 integers from −99 to 99, separated by commas.'
            : 'Use up to 10 sorted integers from −99 to 99, separated by commas.')}
          {topic === 'prefix-sums' ? <>{field('left', 'Left index')}{field('right', 'Right index (exclusive)')}</> : field('target', 'Target')}
        </>}
        {error && <p role="alert" className="text-[rgb(var(--destructive-text))]">{error}</p>}
        <button type="submit" className={buttonClass}>Run walkthrough</button>
      </form>
    </details>
    <p><strong>Input.</strong> {describeInput(input)}</p>
    <p className="rounded-lg border-l-2 border-[rgb(var(--primary))] pl-3"><strong>Invariant.</strong> {trace.invariant}</p>
    <div aria-live="polite" aria-atomic="true" className="space-y-1">
      <p className="text-xs font-semibold text-[rgb(var(--muted-foreground))]">Step {step + 1} of {trace.steps.length}</p>
      <p className="font-semibold">{current.title}</p>
      <p>{current.explanation}</p>
    </div>
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      {current.facts.map(item => <p key={item.label}><span className="text-[rgb(var(--muted-foreground))]">{item.label} </span><strong>{item.value}</strong></p>)}
    </div>
    {current.rows.map(row => <div key={row.label}>
      <p className="font-semibold">{row.label}</p>
      {row.cells.length === 0 ? <p className="text-[rgb(var(--muted-foreground))]">Empty</p> :
        <ol aria-label={row.label} className="flex flex-wrap gap-2">
          {row.cells.map((item, index) => <li key={`${item.label}-${index}`} className={'min-w-16 rounded-lg border p-2 text-center ' + toneStyles[item.tone]}>
            <span className="block text-xs text-[rgb(var(--muted-foreground))]">{item.label}</span>
            <strong className="block">{item.value}</strong>
            <span className="block text-xs text-[rgb(var(--muted-foreground))]">{toneLabels[item.tone]}</span>
          </li>)}
        </ol>}
    </div>)}
    <div className="flex flex-wrap gap-2" aria-label="Walkthrough controls" role="group">
      <button type="button" className={buttonClass} aria-disabled={step === 0} onClick={() => { if (step > 0) setStep(step - 1); }}>Previous step</button>
      <button type="button" className={buttonClass} aria-disabled={step === last} onClick={() => { if (step < last) setStep(step + 1); }}>Next step</button>
      <button type="button" className={buttonClass} onClick={() => setStep(0)}>Reset steps</button>
    </div>
  </section>;
}
