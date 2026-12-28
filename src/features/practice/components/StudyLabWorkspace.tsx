import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import labCases from '@/features/practice/study/labCases.json';
import { LAB_GUIDANCE } from '@/features/practice/study/labGuidance';
import { discardHeldLabDraft, openLabDraft, readLabDraft, readLegacyLabDraft, saveLabDraft, type RunnableLabTopic } from '@/features/practice/model/studyLab';
import { SOLUTION_LANGUAGES, starterSource, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';
import { describeTestResult, runLocalTests, type LocalTestCase, type LocalTestResult } from '@/features/solve/model/solutionRunner';

const SolutionEditor = lazy(() => import('@/features/solve/components/SolutionEditor')
  .then(module => ({ default: module.SolutionEditor })));

class EditorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <><p role="alert">The highlighted editor could not load. Use the plain editor below.</p>
      {this.props.fallback}</> : this.props.children;
  }
}

interface LabProps { topic: RunnableLabTopic; scope: string; allowLegacyRecovery?: boolean }

export function StudyLabWorkspace(props: LabProps) {
  return <LabWorkspace key={props.scope + ':' + props.topic} {...props} />;
}

function LabWorkspace({ topic, scope, allowLegacyRecovery = false }: LabProps) {
  const lab = labCases[topic];
  const guidance = LAB_GUIDANCE[topic];
  const [opened, setOpened] = useState(false);
  const [language, setLanguage] = useState<SolutionLanguage>('cpp17');
  const [draft, setDraft] = useState(() => openLabDraft(scope, topic, 'cpp17'));
  const base = useRef(draft.base);
  const source = draft.source;
  const [highlight, setHighlight] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<LocalTestResult[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [custom, setCustom] = useState<LocalTestCase[]>([]);
  const [customInput, setCustomInput] = useState('');
  const [customExpected, setCustomExpected] = useState('');
  const customId = useRef(0);
  const [imported, setImported] = useState<{ name: string; source: string } | null>(null);
  const importGeneration = useRef(0);
  const run = useRef<AbortController | null>(null);
  const cases: LocalTestCase[] = [...lab.cases.map(([input, expected], index) => ({
    id: `lab-${index + 1}`, label: `Example ${index + 1}`, input, expected,
  })), ...custom];

  const stop = () => {
    const current = run.current;
    run.current = null;
    current?.abort();
    setRunning(false);
  };
  useEffect(() => () => {
    importGeneration.current++;
    const current = run.current;
    run.current = null;
    current?.abort();
  }, []);

  const changeSource = (value: string, replace = false) => {
    importGeneration.current++;
    setImported(null);
    if (run.current) { stop(); setMessage('Run stopped because the code changed.'); }
    const status = saveLabDraft(scope, topic, language, value, base.current, replace);
    if (status === 'saved') base.current = value;
    setDraft({ source: value, readable: true, base: base.current, status });
    setResults([]);
    setConfirmClear(false);
  };
  const changeLanguage = (value: SolutionLanguage) => {
    importGeneration.current++;
    setImported(null);
    stop();
    setLanguage(value);
    const next = openLabDraft(scope, topic, value);
    base.current = next.base;
    setDraft(next);
    setResults([]);
    setMessage('');
    setConfirmClear(false);
  };
  const changeCases = (next: LocalTestCase[]) => {
    if (run.current) stop();
    setCustom(next);
    setResults([]);
    setMessage('Test cases changed. Run examples again to check them.');
  };
  const importDraft = async (file: File) => {
    const generation = ++importGeneration.current;
    setImported(null);
    if (file.size > 262144) { setMessage('Choose a code file no larger than 256 KiB.'); return; }
    try {
      const code = await file.text();
      if (generation !== importGeneration.current) return;
      if (code.includes('\u0000')) { setMessage('This file does not look like text code.'); return; }
      setImported({ name: file.name, source: code });
      setMessage('Review the imported code before replacing this draft.');
    } catch {
      if (generation === importGeneration.current) setMessage('The file could not be read. Try again.');
    }
  };
  const exportDraft = () => {
    try {
      const extension = language === 'cpp17' ? 'cpp' : language === 'python3' ? 'py' : 'java';
      const url = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${topic}-lab.${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('Code file download started.');
    } catch {
      setMessage('Download could not start. Copy the code from the editor instead.');
    }
  };
  const runExamples = async () => {
    if (run.current || !draft.readable) return;
    const controller = new AbortController();
    run.current = controller;
    setRunning(true);
    setResults([]);
    setMessage('Starting the browser runtime…');
    try {
      const output = await runLocalTests(language, source, cases, status => {
        if (run.current === controller) setMessage(status);
      }, controller.signal);
      if (run.current !== controller) return;
      setResults(output);
      setMessage(`${output.filter(item => item.verdict === 'passed').length} of ${output.length} examples passed.`);
    } catch (error) {
      if (run.current !== controller) return;
      setMessage(error instanceof Error ? error.message : 'The runtime could not start. Try again.');
    } finally {
      if (run.current === controller) { run.current = null; setRunning(false); }
    }
  };
  const plainEditor = <label className="block font-medium">Lab code
    <textarea value={source} disabled={!draft.readable} onChange={event => changeSource(event.target.value)} spellCheck={false}
      className="input-field mt-1 min-h-64 w-full resize-y font-mono text-sm" />
  </label>;

  return <details className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-3"
    onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className="cursor-pointer font-semibold text-[rgb(var(--primary))]">Code this lab locally</summary>
    {opened && <div className="space-y-3">
      <p><strong>Input format.</strong> {lab.input}</p>
      <p><strong>Output format.</strong> {lab.output}</p>
      <p><strong>Constraints.</strong> {guidance.constraints}</p>
      <details>
        <summary className="cursor-pointer text-[rgb(var(--primary))]">Get an approach hint</summary>
        <div className="mt-2 space-y-1 text-sm"><p>{guidance.hint}</p><p>Target time {guidance.time}.</p></div>
      </details>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">
        Drafts stay in this browser, separately for each profile, language and lab. Running examples may download the language runtime
        from a CDN. Code executes in a browser worker. Examples are public and do not count as judged submissions or mastery.
      </p>
      <details>
        <summary className="cursor-pointer text-[rgb(var(--primary))]">Inspect example inputs and outputs</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {cases.map(item => <div key={item.id} className="space-y-1 rounded-lg border border-[rgb(var(--card-border))] p-2">
            <p className="font-medium">{item.label}</p>
            <p>Input</p><pre className="overflow-x-auto whitespace-pre-wrap text-xs">{item.input}</pre>
            <p>Expected output</p><pre className="overflow-x-auto whitespace-pre-wrap text-xs">{item.expected}</pre>
          </div>)}
        </div>
      </details>
      <details>
        <summary className="cursor-pointer text-[rgb(var(--primary))]">Add your own test cases</summary>
        <div className="mt-2 space-y-2">
          <p className="text-sm">Custom cases stay in this open lesson. Supply both input and expected output.</p>
          {custom.map(item => <div key={item.id} className="space-y-1 rounded-lg border p-2">
            <p className="font-medium">{item.label}</p>
            <pre className="whitespace-pre-wrap text-xs">Input: {item.input}</pre>
            <pre className="whitespace-pre-wrap text-xs">Expected: {item.expected}</pre>
            <button type="button" className="min-h-11 underline"
              onClick={() => changeCases(custom.filter(test => test.id !== item.id))}>Remove {item.label}</button>
          </div>)}
          {custom.length < 5 ? <form className="space-y-2" onSubmit={event => {
            event.preventDefault();
            if (!customInput.trim() || !customExpected.trim()) return;
            const id = ++customId.current;
            changeCases([...custom, { id: `custom-${id}`, label: `Custom ${id}`, input: customInput, expected: customExpected }]);
            setCustomInput(''); setCustomExpected('');
          }}>
            <label className="block">Custom input
              <textarea className="input-field mt-1 w-full font-mono" required maxLength={20000}
                value={customInput} onChange={event => setCustomInput(event.target.value)} />
            </label>
            <label className="block">Expected output
              <textarea className="input-field mt-1 w-full font-mono" required maxLength={20000}
                value={customExpected} onChange={event => setCustomExpected(event.target.value)} />
            </label>
            <button type="submit" className="min-h-11 rounded-lg border px-3"
              disabled={!customInput.trim() || !customExpected.trim()}>Add custom test</button>
          </form> : <p>Five custom cases added. Remove one to add another.</p>}
        </div>
      </details>
      <label className="block font-medium">Lab language
        <select className="input-field mt-1 min-h-11" value={language}
          onChange={event => changeLanguage(event.target.value as SolutionLanguage)}>
          {SOLUTION_LANGUAGES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      {language === 'java17' && <p className="text-xs">Java 17 runs with CheerpJ Community.{' '}
        <a href="https://cheerpj.com" target="_blank" rel="noreferrer" className="underline">Built with CheerpJ</a>.
      </p>}
      <details>
        <summary className="cursor-pointer text-[rgb(var(--primary))]">Import or export this draft</summary>
        <div className="mt-2 space-y-2">
          <p className="text-sm">Files stay on this device. Importing replaces the selected language’s draft only after confirmation.</p>
          <button type="button" className="min-h-11 rounded-lg border px-3" disabled={!draft.readable}
            onClick={exportDraft}>Download code</button>
          {allowLegacyRecovery && <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => {
            importGeneration.current++;
            const code = readLegacyLabDraft(topic, language);
            setImported(code === null ? null : { name: 'unassigned browser draft', source: code });
            setMessage(code === null ? 'No readable unassigned draft was found.' : 'Review the unassigned draft before replacing this copy.');
          }}>Preview unassigned draft</button>}
          <label className="block">Choose a code file
            <input type="file" accept=".cpp,.cc,.cxx,.py,.java,.txt,text/plain" className="mt-1 block max-w-full"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void importDraft(file);
              }} />
          </label>
          {imported && <div className="space-y-2 rounded-lg border p-2">
            <p>Preview {imported.name} for {SOLUTION_LANGUAGES.find(item => item.value === language)?.label}</p>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{imported.source.slice(0, 2000)}
              {imported.source.length > 2000 ? '\n… preview truncated' : ''}</pre>
            <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => {
              changeSource(imported.source, !draft.readable); setMessage('Imported code is now in the editor.');
            }}>{imported.name === 'unassigned browser draft' ? 'Replace draft with recovered code' : 'Replace draft with this file'}</button>
            <button type="button" className="min-h-11 px-3 underline" onClick={() => {
              importGeneration.current++; setImported(null); setMessage('Import cancelled.');
            }}>Cancel import</button>
          </div>}
        </div>
      </details>
      {!draft.readable && <p role="alert">The saved draft could not be read. Editing is paused to protect it.{' '}
        <button type="button" className="underline" onClick={() => {
          const next = openLabDraft(scope, topic, language); base.current = next.base; setDraft(next);
        }}>Retry reading</button>
      </p>}
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={highlight} onChange={event => setHighlight(event.target.checked)} />
        Use syntax-highlighted editor
      </label>
      {highlight && draft.readable ? <EditorBoundary fallback={plainEditor}>
        <Suspense fallback={<p role="status">Loading the editor…</p>}>
          <SolutionEditor language={language} value={source} onChange={changeSource} />
        </Suspense>
      </EditorBoundary> : plainEditor}
      {draft.status === 'unsaved' && <p role="alert">Browser storage is unavailable. This draft is held in this tab.{' '}
        <button type="button" className="underline" onClick={() => changeSource(source)}>Retry saving</button>
      </p>}
      {draft.status === 'conflict' && <div role="alert" className="space-y-2">
        <p>The saved draft changed or could not be read. Your version is held in this tab.</p>
        <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => changeSource(source, true)}>
          Keep my version
        </button>{' '}
        <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => {
          const saved = readLabDraft(scope, topic, language);
          if (!saved.readable) { setMessage('The saved draft could not be read. Try again.'); return; }
          discardHeldLabDraft(scope, topic, language);
          base.current = saved.source;
          setDraft({ ...saved, base: saved.source, status: 'saved' });
          setResults([]); setMessage('Loaded the saved version.');
        }}>Load saved version</button>
      </div>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="min-h-11 rounded-lg border px-3 font-medium" disabled={running || !draft.readable}
          onClick={() => void runExamples()}>Run examples</button>
        {running && <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => {
          stop(); setMessage('Run cancelled.');
        }}>Stop run</button>}
        {confirmClear ? <>
          <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => {
            changeSource(starterSource(language)); setConfirmClear(false); setMessage('Draft reset to the starter code.');
          }}>Confirm reset</button>
          <button type="button" className="min-h-11 rounded-lg border px-3" onClick={() => setConfirmClear(false)}>Keep draft</button>
        </> : <button type="button" className="min-h-11 rounded-lg border px-3" disabled={!draft.readable} onClick={() => setConfirmClear(true)}>
          Reset draft
        </button>}
      </div>
      <p role="status">{message}</p>
      {results.length > 0 && <ol className="space-y-2" aria-label="Example results">
        {results.map(result => <li key={result.id} className="rounded-lg border border-[rgb(var(--card-border))] p-3">
          <p className="font-semibold">{result.label} · {result.verdict}</p>
          <p>{describeTestResult(result)}</p>
          <p>Actual output</p><pre className="overflow-x-auto whitespace-pre-wrap text-xs">{result.actual || '(empty)'}</pre>
          {result.stderr && <><p>Standard error</p><pre className="overflow-x-auto whitespace-pre-wrap text-xs">{result.stderr}</pre></>}
        </li>)}
      </ol>}
    </div>}
  </details>;
}
