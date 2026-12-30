import { useEffect, useRef, useState } from 'react';
import { deleteLabDraft, discardHeldLabDraft, openLabDraft, readLabDraft, saveLabDraft, type LabDraftTopic } from '@/features/practice/model/studyLab';
import { readTransfer, removeTransfer, saveTransfer, TRANSFER_TASKS, TRANSFER_UPDATED, transferCases, transferKey,
  type TransferProgress, type TransferTopic } from '@/features/practice/model/transferTask';
import { SOLUTION_LANGUAGES, starterSource, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';
import { runLocalTests } from '@/features/solve/model/solutionRunner';

const action = 'min-h-11 rounded-lg px-3 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50';

/** A delayed original coding task, with local evidence kept apart from mastery. */
export function TransferChallenge({ learningKey, topic }: { learningKey: string; topic: TransferTopic }) {
  const task = TRANSFER_TASKS[topic];
  const draftTopic: LabDraftTopic = `transfer-${topic}`;
  const [initial] = useState(() => readTransfer(learningKey, topic));
  const [progress, setProgress] = useState<TransferProgress | null>(initial.progress);
  const latest = useRef(progress);
  const [error, setError] = useState(initial.error);
  const [now, setNow] = useState(Date.now);
  const [language, setLanguage] = useState<SolutionLanguage>('cpp17');
  const [draft, setDraft] = useState(() => openLabDraft(learningKey, draftTopic, 'cpp17'));
  const base = useRef(draft.base);
  const [message, setMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [verified, setVerified] = useState(false);
  const [explanation, setExplanation] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmDraft, setConfirmDraft] = useState(false);
  const run = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfterAction = useRef(false);
  const due = !!progress && now >= progress.dueAt;

  useEffect(() => {
    if (focusAfterAction.current) { focusAfterAction.current = false; heading.current?.focus(); }
  }, [progress]);

  useEffect(() => {
    const refresh = () => {
      const saved = readTransfer(learningKey, topic);
      if (JSON.stringify(saved.progress) !== JSON.stringify(latest.current)) {
        latest.current = saved.progress; setProgress(saved.progress); setVerified(false);
      }
      setError(saved.error); setNow(Date.now());
    };
    const storage = (event: StorageEvent) => { if (event.key === null || event.key === transferKey(learningKey, topic)) refresh(); };
    window.addEventListener('storage', storage);
    window.addEventListener(TRANSFER_UPDATED, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', storage); window.removeEventListener(TRANSFER_UPDATED, refresh);
      window.removeEventListener('focus', refresh);
      run.current?.abort(); run.current = null;
    };
  }, [learningKey, topic]);

  useEffect(() => {
    if (!progress || progress.dueAt <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(progress.dueAt - now, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [progress, now]);

  const update = (type: 'schedule' | 'start' | 'hint' | 'run' | 'complete', expected = latest.current) => {
    const result = saveTransfer(learningKey, topic, expected, { type }, Date.now());
    if (!result.error && (type === 'schedule' || type === 'start' || type === 'complete')) focusAfterAction.current = true;
    latest.current = result.progress; setProgress(result.progress); setError(result.error); setNow(Date.now());
    return !result.error;
  };
  const stop = () => { run.current?.abort(); run.current = null; setRunning(false); };
  const changeSource = (source: string, replace = false) => {
    if (run.current) stop();
    setVerified(false); setMessage('');
    const status = saveLabDraft(learningKey, draftTopic, language, source, base.current, replace);
    if (status === 'saved') base.current = source;
    setDraft({ source, readable: true, base: base.current, status });
  };
  const changeLanguage = (nextLanguage: SolutionLanguage) => {
    stop(); setVerified(false); setConfirmDraft(false); setMessage(''); setLanguage(nextLanguage);
    const next = openLabDraft(learningKey, draftTopic, nextLanguage);
    base.current = next.base; setDraft(next);
  };
  const runTests = async (check: boolean) => {
    if (run.current || !draft.readable || !latest.current) return;
    const expected = latest.current;
    const controller = new AbortController(); run.current = controller;
    setRunning(true); setVerified(false); setMessage('Starting the browser runtime…');
    try {
      const results = await runLocalTests(language, draft.source, transferCases(topic, check), status => {
        if (run.current === controller) setMessage(status);
      }, controller.signal);
      if (run.current !== controller) return;
      if (!update('run', expected)) return;
      const passed = results.length > 0 && results.every(result => result.verdict === 'passed');
      setVerified(check && passed);
      setMessage(check ? passed ? 'All local checks passed. Explain your approach to record the result.'
        : 'Some local checks failed. Revisit the boundaries and try again.'
        : `${results.filter(result => result.verdict === 'passed').length} of ${results.length} examples passed.`);
    } catch (cause) {
      if (run.current === controller) setMessage(cause instanceof Error ? cause.message : 'The runtime could not start. Retry.');
    } finally {
      if (run.current === controller) { run.current = null; setRunning(false); }
    }
  };

  return <section aria-label="Delayed transfer practice" className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-4">
    <h6 ref={heading} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">Delayed transfer practice</h6>
    {!progress && <><p>After completing an independent problem, schedule a different coding task for 24 hours later. The schedule and evidence stay in this browser.</p>
      <button type="button" className={action} onClick={() => update('schedule')}>Schedule transfer in 24 hours</button></>}
    {progress && progress.completedAt === null && !progress.startedAt && <>
      <p>{due ? 'Your fresh transfer task is ready.' : 'Transfer task due ' + new Date(progress.dueAt).toLocaleString() + '.'}</p>
      {due && <button type="button" className={action} onClick={() => update('start')}>Start transfer task</button>}
    </>}
    {progress?.startedAt != null && progress.completedAt === null && <>
      <h6 className="font-semibold">{task.title}</h6>
      <p>{task.statement}</p><p><strong>Input and output.</strong> {task.format}</p><p><strong>Constraints.</strong> {task.constraints}</p>
      <details><summary className="cursor-pointer">View examples</summary>
        {task.examples.map(([input, output], index) => <div key={input} className="mt-2">
          <p>Example {index + 1}</p><pre className="overflow-x-auto text-xs">{input}</pre><p>Output</p><pre className="text-xs">{output}</pre>
        </div>)}
      </details>
      {task.hints.slice(0, progress.hintsUsed).map(hint => <p key={hint}>{hint}</p>)}
      {progress.hintsUsed < task.hints.length && <button type="button" className={action} disabled={running}
        onClick={() => update('hint')}>Show hint {progress.hintsUsed + 1}</button>}
      <p className="text-sm">The first run may download a language runtime from a third-party CDN. Code runs in a browser worker. Local checks do not produce a Codeforces verdict.</p>
      <label className="block">Language <select className="input-field ml-2 min-h-11" value={language}
        onChange={event => changeLanguage(event.target.value as SolutionLanguage)}>
        {SOLUTION_LANGUAGES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select></label>
      {language === 'java17' && <p className="text-xs">Java 17 runs with CheerpJ Community.{' '}
        <a href="https://cheerpj.com" target="_blank" rel="noreferrer" className="underline">Built with CheerpJ</a>.</p>}
      <label className="block">Transfer code<textarea className="input-field mt-1 min-h-52 w-full font-mono text-sm" spellCheck={false}
        value={draft.source} disabled={!draft.readable} onChange={event => changeSource(event.target.value)} /></label>
      {!confirmDraft ? <button type="button" className={action} onClick={() => setConfirmDraft(true)}>Clear this language draft</button>
        : <div className="flex flex-wrap gap-2"><span>Replace this draft with starter code?</span>
          <button type="button" className={action} onClick={() => { changeSource(starterSource(language)); setConfirmDraft(false); }}>Confirm clear draft</button>
          <button type="button" className={action} onClick={() => setConfirmDraft(false)}>Cancel</button></div>}
      {draft.status !== 'saved' && <div role="alert" className="space-y-1"><p>Draft changes could not be saved safely.</p>
        <button type="button" className={action} onClick={() => changeSource(draft.source, true)}>Replace saved draft</button>
        <button type="button" className={action} onClick={() => {
          const saved = readLabDraft(learningKey, draftTopic, language);
          if (!saved.readable) { setMessage('The saved draft is unavailable.'); return; }
          if (run.current) stop();
          discardHeldLabDraft(learningKey, draftTopic, language); base.current = saved.source;
          setDraft({ ...saved, base: saved.source, status: 'saved' }); setVerified(false);
        }}>Load saved draft</button></div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={action} disabled={running} onClick={() => void runTests(false)}>Run examples</button>
        <button type="button" className={action} disabled={running} onClick={() => void runTests(true)}>Check transfer</button>
        {running && <button type="button" className={action} onClick={() => { stop(); setMessage('Run cancelled.'); }}>Stop run</button>}
      </div>
      <label className="block">Explain your approach<textarea className="input-field mt-1 min-h-24 w-full" maxLength={2000}
        value={explanation} onChange={event => setExplanation(event.target.value)} /></label>
      <p className="text-xs">Your explanation is used for reflection and is not stored or sent.</p>
      <button type="button" className={action} disabled={!verified || !explanation.trim() || running}
        onClick={() => { if (update('complete')) setMessage('Transfer result recorded in this browser.'); }}>Record transfer result</button>
    </>}
    {progress?.completedAt != null && progress.startedAt != null && <>
      <p role="status">Transfer completed · {progress.hintsUsed ? 'with hints' : 'without hints'} · {progress.runs} local runs ·{' '}
        {Math.round((progress.completedAt - progress.startedAt) / 1000)} seconds elapsed, including time away.</p>
      <p>{task.explanation}</p><p className="text-xs">Local checks and a written reflection do not establish an official verdict or verified mastery.</p>
    </>}
    {progress && (!confirmRemove ? <button type="button" className={action} onClick={() => setConfirmRemove(true)}>Delete transfer record</button>
      : <div className="space-y-1"><p>Delete this schedule, its results and all transfer code drafts for this topic?</p>
        <button type="button" className={action} onClick={() => {
          const saved = readTransfer(learningKey, topic);
          if (saved.error || JSON.stringify(saved.progress) !== JSON.stringify(progress)) {
            setError(saved.error ?? 'Transfer progress changed in another tab. Review it before deleting.');
            latest.current = saved.progress; setProgress(saved.progress); setConfirmRemove(false); return;
          }
          stop();
          if (!SOLUTION_LANGUAGES.every(option => deleteLabDraft(learningKey, draftTopic, option.value))) {
            setError('Some code drafts could not be deleted. Check browser storage and retry.'); setConfirmRemove(false); return;
          }
          const failure = removeTransfer(learningKey, topic, progress);
          setError(failure); setConfirmRemove(false);
          if (!failure) {
            const next = openLabDraft(learningKey, draftTopic, language); base.current = next.base; setDraft(next);
            latest.current = null; setProgress(null); setVerified(false); setExplanation(''); setMessage('Transfer record and code drafts deleted.');
          }
          else { const saved = readTransfer(learningKey, topic); latest.current = saved.progress; setProgress(saved.progress); }
        }}>Confirm delete record</button>
        <button type="button" className={action} onClick={() => setConfirmRemove(false)}>Cancel</button></div>)}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
