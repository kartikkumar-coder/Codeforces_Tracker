import { useId, useMemo, useState } from 'react';
import { WALKTHROUGH_DETAILS } from '@/features/practice/study/walkthroughDetails';
import {
  buildWalkthrough, describeExtra, draftFromInput, isExtraInput, nextStepQuestion, parseWalkthroughDraft, WALKTHROUGH_PRESETS,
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
  if (isExtraInput(input)) return describeExtra(input);
  if (input.kind === 'graphs') return `Vertices 1–${input.vertices}; start ${input.start}; edges ${input.edges.map(([a, b]) => `${a}–${b}`).join(', ') || 'none'}.`;
  if (input.kind === 'shortest-paths') return `Vertices 1–${input.vertices}, start ${input.start}. Weighted edges ${input.edges.map(([a, b, w]) => `${a}–${b}:${w}`).join(', ') || 'none'}.`;
  if (input.kind === 'dsu') return `Vertices 1–${input.vertices}. Unions ${input.edges.map(([a, b]) => `${a}–${b}`).join(', ') || 'none'}.`;
  const values = `[${input.values.join(', ')}]`;
  if (input.kind === 'segment-tree') return `${values}, query [${input.left}, ${input.right}), update index ${input.updateIndex} to ${input.updateValue}.`;
  if (input.kind === 'dp') return `Coins ${values}, amount ${input.target}.`;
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
  const [predicting, setPredicting] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const trace = useMemo(() => buildWalkthrough(input), [input]);
  const current = trace.steps[step];
  const last = trace.steps.length - 1;
  const question = nextStepQuestion(trace, step);
  const moveTo = (index: number) => { setStep(index); setPredicting(false); setSelected(null); };

  const choosePreset = (value: string) => {
    const selected = presets[Number(value)];
    if (!selected) return;
    setPreset(value); setInput(selected.input); setDraft(draftFromInput(selected.input)); moveTo(0); setError(null);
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
      <p className="font-medium">{WALKTHROUGH_DETAILS[topic].name}</p>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">Algorithm time {WALKTHROUGH_DETAILS[topic].time}. The teaching trace adds work.</p>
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
        setInput(parsed.input); setPreset('custom'); moveTo(0); setError(null);
      }}>
        {topic === 'implementation' || topic === 'brute-force' || topic === 'backtracking' ? <>
          {field('values', 'Array values', topic === 'implementation' ? 'Use 1 to 8 digits from 0 to 9.'
            : topic === 'brute-force' ? 'Use 2 to 7 integers from −9 to 9.' : 'Use 1 to 6 positive integers from 1 to 9.')}
          {field('target', 'Target')}
        </> : topic === 'data-structures' ? <>
          {field('values', 'Operations', 'Use up to 8 integers from −9 to 9 or the word pop, separated by commas.')}
        </> : topic === 'bitmasks' ? <>
          {field('target', 'Set size', 'Use an integer from 0 to 5.')}
        </> : topic === 'combinatorics' ? <>
          {field('left', 'Set size', 'Use 0 ≤ k ≤ n ≤ 8.')}{field('right', 'Number to choose')}
        </> : topic === 'divide-conquer' ? <>
          {field('values', 'Array values', 'Use 1 to 8 integers from −99 to 99.')}
        </> : topic === 'sorting' ? <>
          {field('values', 'Array values', 'Use 1 to 8 integers from −99 to 99.')}
        </> : topic === 'strings' ? <>
          {field('values', 'Text', 'Use 1 to 12 lowercase letters.')}
          {field('target', 'Pattern', 'Use 1 to 6 lowercase letters.')}
        </> : topic === 'number-theory' ? <>
          {field('left', 'First integer', 'Use 0 to 99, with at least one nonzero integer.')}
          {field('right', 'Second integer')}
        </> : topic === 'greedy' ? <>
          {field('edges', 'Meeting intervals', 'Use up to 8 half-open intervals such as 0-3, 3-5.')}
        </> : topic === 'dsu' ? <>
          {field('vertices', 'Number of vertices', 'Use 1 to 8 vertices, numbered from 1.')}
          {field('edges', 'Union operations', 'Up to 12 pairs such as 1-2, 2-3. Repeated unions are allowed.')}
        </> : topic === 'segment-tree' ? <>
          {field('values', 'Array values', 'Use 1 to 8 integers from −99 to 99.')}
          {field('left', 'Left index')}{field('right', 'Right index (exclusive)')}
          {field('updateIndex', 'Index to update')}{field('updateValue', 'New value')}
        </> : topic === 'graphs' || topic === 'shortest-paths' || topic === 'trees' ? <>
          {field('vertices', 'Number of vertices', topic === 'shortest-paths' ? 'Use 1 to 7 vertices, numbered from 1.' : 'Use 1 to 8 vertices, numbered from 1.')}
          {field('edges', 'Undirected edges', topic === 'trees' ? 'Use a connected tree, such as 1-2, 2-3.' : topic === 'graphs'
            ? 'Up to 16 distinct edges, such as 1-2, 2-3. Leave blank for no edges.'
            : 'Up to 12 edges with weights 0 to 20, such as 1-2:4, 2-3:0.')}
          {field('start', 'Start vertex')}
        </> : topic === 'dp' ? <>
          {field('values', 'Coin values', 'Use 1 to 6 distinct integers from 1 to 10. Coins can be reused.')}
          {field('target', 'Target amount', 'Use an integer from 0 to 20.')}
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
            <span className="block text-xs text-[rgb(var(--foreground))]">{item.label}</span>
            <strong className="block">{item.value}</strong>
            <span className="block text-xs text-[rgb(var(--foreground))]">{toneLabels[item.tone]}</span>
          </li>)}
        </ol>}
    </div>)}
    {question && <button type="button" className={buttonClass} aria-expanded={predicting}
      onClick={() => { setPredicting(!predicting); setSelected(null); }}>
      {predicting ? 'Close prediction' : 'Predict the next step'}
    </button>}
    {question && predicting && <fieldset className="space-y-2 rounded-lg border border-[rgb(var(--card-border))] p-3">
      <legend className="font-semibold">What happens next?</legend>
      <div className="flex flex-wrap gap-2">{question.options.map(option =>
        <button key={option} type="button" className={buttonClass} aria-pressed={selected === option}
          onClick={() => setSelected(option)}>{option}</button>)}</div>
      {selected && <p role="status" className="text-sm">{selected === question.answer
        ? `Correct. ${question.explanation}` : 'Try again. Use the current state and invariant to choose the next step.'}</p>}
    </fieldset>}
    <div className="flex flex-wrap gap-2" aria-label="Walkthrough controls" role="group">
      <button type="button" className={buttonClass} aria-disabled={step === 0} onClick={() => { if (step > 0) moveTo(step - 1); }}>Previous step</button>
      <button type="button" className={buttonClass} aria-disabled={step === last} onClick={() => { if (step < last) moveTo(step + 1); }}>Next step</button>
      <button type="button" className={buttonClass} onClick={() => moveTo(0)}>Reset steps</button>
    </div>
  </section>;
}
