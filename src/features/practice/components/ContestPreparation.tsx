import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cfApi } from '@/shared/api/api';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { acknowledgeContestCheckpoint, CHECKPOINT_MINUTES, CONTEST_GOALS, CONTEST_MINUTES, contestCheckpoint, contestElapsed,
  contestProblems, contestStorageKey, contestStrategyReview, createContestSession, focusContestProblem, observeContest,
  transitionContest, type CheckpointMinutes, type ContestGoal, type ContestMinutes, type ContestSession } from '@/features/practice/model/contestTraining';
import { useContestStore } from '@/features/practice/model/useContestStore';
import { reviewKey, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import { solvePath } from '@/app/navigation';
import type { CFProblem, CFSubmission } from '@/shared/types';

const control = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-sm text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';
const button = control + ' font-medium text-[rgb(var(--primary))] disabled:cursor-not-allowed disabled:opacity-60';
const title = (id: string) => PRACTICE_TOPICS.find(topic => topic.id === id)?.title ?? id;
const goalLabels: Record<ContestGoal, string> = { none: 'No strategy goal', 'easy-first': 'Solve accessible problems first',
  'time-box': 'Limit time spent when stuck', balanced: 'Balance progress and time' };
const formatTime = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
};

interface Props {
  accountId: string | null; handle: string; problems: readonly CFProblem[]; problemsLoading: boolean; problemsFailed: boolean;
  submissions: readonly CFSubmission[] | null; submissionsLoading: boolean; canLoadOlder: boolean; historyStale?: boolean;
  onRefreshHistory?: () => Promise<boolean>; reviewKeys: ReadonlySet<string>;
  onRequestProblems?: () => void; onRetryProblems?: () => void;
  onReview: (problem: ReviewProblem, topicId: string) => void; onLog: (problem: ReviewProblem, topicId: string) => void;
}

export function ContestPreparation({ accountId, handle, problems, problemsLoading, problemsFailed, submissions,
  submissionsLoading, canLoadOlder, historyStale = false, onRefreshHistory, reviewKeys, onReview, onLog, onRequestProblems, onRetryProblems }: Props) {
  const { store, error, update, reload } = useContestStore(contestStorageKey(accountId, handle));
  const [setup, setSetup] = useState(false);
  const [search, setSearch] = useState('');
  const [contestId, setContestId] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<ContestMinutes>(120);
  const [goal, setGoal] = useState<ContestGoal>('none');
  const [checkpoint, setCheckpoint] = useState<CheckpointMinutes>(15);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const active = store.sessions.find(session => session.status !== 'finished');
  const session = store.sessions.find(item => item.id === selectedId) ?? active ?? store.sessions[0];
  const contests = useQuery({ queryKey: ['contest-preparation-contests'], queryFn: () => cfApi.getContestCatalog(),
    staleTime: query => query.state.data?.stale ? 0 : 5 * 60 * 1000, enabled: setup });
  const contestIds = useMemo(() => new Set(problems.filter(p => p.type === 'PROGRAMMING' && p.contestId !== undefined)
    .map(p => p.contestId!)), [problems]);
  const options = useMemo(() => (contests.data?.contests ?? []).filter(c => c.phase === 'FINISHED' && contestIds.has(c.id)
    && (c.name.toLowerCase().includes(search.trim().toLowerCase()) || String(c.id).includes(search.trim())))
    .sort((a, b) => b.startTimeSeconds - a.startTimeSeconds).slice(0, 80), [contests.data, contestIds, search]);
  const chosen = (contests.data?.contests ?? []).find(c => c.id === contestId);
  const choices = useMemo(() => contestId === null ? [] : contestProblems(problems, contestId), [problems, contestId]);
  const accepted = useMemo(() => {
    const earliest = new Map<string, number>();
    for (const s of submissions ?? []) {
      if (s.verdict !== 'OK' || !Number.isFinite(s.creationTimeSeconds)) continue;
      const key = reviewKey({ contestId: s.contestId ?? s.problem.contestId ?? 0, index: s.problem.index });
      if (key) earliest.set(key, Math.min(earliest.get(key) ?? Infinity, s.creationTimeSeconds));
    }
    return earliest;
  }, [submissions]);
  const previouslyAccepted = choices.slice(0, 12).filter(p => accepted.has(reviewKey(p.problem))).length;

  const changeSession = (id: string, revision: number, change: (current: ContestSession) => ContestSession) => {
    let stale = false;
    const saved = update(current => {
      const found = current.sessions.find(item => item.id === id);
      if (!found || found.revision !== revision) { stale = true; return current; }
      const next = change(found);
      return next === found ? current : { ...current, sessions: current.sessions.map(item => item.id === id ? next : item) };
    });
    if (stale) setNotice('This session changed in another tab. Review the latest state before trying again.');
    else if (saved) setNotice('');
    return saved && !stale;
  };

  useEffect(() => {
    if (!active || active.status !== 'running') return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, [active]);
  useEffect(() => {
    if (error || !active || active.status !== 'running' || contestElapsed(active, now) < active.minutes * 60_000) return;
    update(current => ({ ...current, sessions: current.sessions.map(item => item.id === active.id && item.revision === active.revision
      ? transitionContest(item, 'finish', now) : item) }));
  }, [active, error, now, update]);
  useEffect(() => {
    if (error || !submissions || submissionsLoading || !store.sessions.length) return;
    update(current => {
      const sessions = current.sessions.map(item => observeContest(item, submissions, Date.now()));
      return sessions.every((item, i) => item === current.sessions[i]) ? current : { ...current, sessions };
    });
  }, [error, submissions, submissionsLoading, store.sessions, update]);

  const start = () => {
    if (!chosen || !choices.length) return;
    const time = Date.now();
    const id = globalThis.crypto?.randomUUID?.() ?? `${time}-${Math.random().toString(36).slice(2)}`;
    const created = createContestSession(id, chosen.id, chosen.name, minutes, choices.slice(0, 12), time,
      { goal, checkpointMinutes: checkpoint });
    if (!created) { setNotice('This contest could not be started.'); return; }
    let unavailable = false;
    const saved = update(current => {
      if (current.sessions.length >= 30 || current.sessions.some(item => item.status !== 'finished')) { unavailable = true; return current; }
      return { ...current, sessions: [created, ...current.sessions] };
    });
    if (unavailable) { setNotice('Finish the active session or remove an old session before starting another.'); return; }
    if (saved) { setNow(time); setSelectedId(id); setSetup(false); setNotice('Session started.'); requestAnimationFrame(() => heading.current?.focus()); }
  };

  const transition = (action: 'pause' | 'resume' | 'finish') => {
    if (!session) return;
    const time = Date.now();
    const next = transitionContest(session, action, time);
    if (next === session) { setNotice('The timer could not change. Finish the session to continue.'); return; }
    if (changeSession(session.id, session.revision, () => next)) {
      setNow(time); setNotice(next.status === 'finished' ? 'Session finished. Review the remaining problems below.' : next.status === 'paused' ? 'Timer paused.' : 'Timer resumed.');
      requestAnimationFrame(() => heading.current?.focus());
    }
  };
  const toggleSelf = (key: string, field: 'selfSolved' | 'selfUpsolved') => {
    if (!session) return;
    changeSession(session.id, session.revision, current => ({ ...current, revision: current.revision + 1,
      [field]: current[field].includes(key) ? current[field].filter(item => item !== key) : [...current[field], key] }));
  };
  const setTopic = (key: string, topicId: string) => {
    if (!session || !PRACTICE_TOPICS.some(topic => topic.id === topicId)) return;
    changeSession(session.id, session.revision, current => ({ ...current, revision: current.revision + 1,
      problems: current.problems.map(item => reviewKey(item.problem) === key ? { ...item, topicId } : item) }));
  };
  const remove = (id: string) => {
    if (!window.confirm('Delete this finished local session?')) return;
    const saved = update(current => ({ ...current, sessions: current.sessions.filter(item => item.id !== id || item.status !== 'finished') }));
    if (saved) { setSelectedId(null); setNotice('Finished session removed.'); }
  };
  const focusProblem = (key: string | null) => {
    if (!session) return;
    changeSession(session.id, session.revision, current => focusContestProblem(current, key, Date.now()));
    setNow(Date.now());
  };
  const acknowledge = () => {
    if (!session) return;
    changeSession(session.id, session.revision, current => acknowledgeContestCheckpoint(current, Date.now()));
  };
  const refresh = async () => {
    if (!onRefreshHistory) return;
    const ok = await onRefreshHistory();
    setNotice(ok ? 'Submission history refreshed.' : 'Submission history could not be refreshed. Saved observations were kept.');
  };
  const solvedDuring = session ? session.problems.filter(p => session.evidence.some(e => e.key === reviewKey(p.problem) && e.acceptedDuring)).length : 0;
  const selfDuring = session ? session.selfSolved.filter(key => !session.evidence.some(e => e.key === key && e.acceptedDuring)).length : 0;
  const work = session?.strategy?.work;
  const currentWork = work?.[work.length - 1];
  const checkpointDue = session ? contestCheckpoint(session, now) : 0;
  const review = session ? contestStrategyReview(session) : [];
  const acceptedOrder = [...review].filter(item => item.acceptedAt !== null)
    .sort((a, b) => a.acceptedAt! - b.acceptedAt! || a.key.localeCompare(b.key));
  const judgedUpsolves = session?.evidence.filter(e => e.acceptedAfter && !e.acceptedDuring).length ?? 0;
  const reportedUpsolves = session?.selfUpsolved.filter(key => !session.evidence.some(e => e.key === key && (e.acceptedDuring || e.acceptedAfter))).length ?? 0;

  return <section aria-labelledby="contest-preparation-title" className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <div><h3 id="contest-preparation-title" className="font-display text-xl font-semibold">Contest preparation</h3>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">Run a local timed past contest, then upsolve the remaining problems. Sessions stay in this browser. Review and journal entries follow your training sync settings.</p></div>
    {error && <div role="alert"><p>{error}</p><button className={button} type="button" onClick={reload}>Retry storage</button></div>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {!active && !setup && <button className={button} type="button" disabled={!!error || store.sessions.length >= 30} onClick={() => { onRequestProblems?.(); setSetup(true); setNotice(''); }}>Set up timed practice</button>}
    {!active && store.sessions.length >= 30 && <p>Remove a finished session to make room for another.</p>}
    {setup && <div className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
      <h4 className="font-semibold">Set up a past contest</h4>
      <label className="block">Search contests<input className={control + ' block w-full'} value={search} onChange={e => { setSearch(e.target.value); setContestId(null); }} placeholder="Name or contest ID" /></label>
      {contests.isPending || problemsLoading ? <p role="status">Loading contests and problems…</p> : null}
      {(contests.isError || problemsFailed) && <div role="alert">Contest problems could not be loaded.{' '}
        {contests.isError && <button className={button} type="button" onClick={() => void contests.refetch()}>Retry contests</button>}
        {problemsFailed && (onRetryProblems
          ? <button className={button} type="button" onClick={onRetryProblems}>Retry full problem bank</button>
          : <span>Use Retry problems above.</span>)}</div>}
      {contests.data?.stale && <p role="status">The contest list may be out of date.{' '}
        <button className={button} type="button" onClick={() => void contests.refetch()}>Retry contests</button></p>}
      {!contests.isPending && !contests.isError && !problemsLoading && !problemsFailed && <>
        <label className="block">Past contest<select className={control + ' block w-full'} value={contestId ?? ''} onChange={e => setContestId(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Choose a contest</option>{options.map(c => <option key={c.id} value={c.id}>{c.name} · {c.id}</option>)}
        </select></label>
        {!options.length && <p>No matching finished contests with available problems.</p>}
        {choices.length > 0 && <p>{Math.min(12, choices.length)} problems selected{choices.length > 12 ? ' from the start of this contest' : ''} · {choices.slice(0, 12).map(p => p.problem.index).join(', ')}.</p>}
        {previouslyAccepted > 0 && <p>{previouslyAccepted} problems in this contest have a previous acceptance in the available history.</p>}
      </>}
      <label className="block">Time limit<select className={control + ' block w-full'} value={minutes} onChange={e => setMinutes(Number(e.target.value) as ContestMinutes)}>
        {CONTEST_MINUTES.map(m => <option key={m} value={m}>{m} minutes</option>)}</select></label>
      <label className="block">Strategy goal<select className={control + ' block w-full'} value={goal} onChange={e => setGoal(e.target.value as ContestGoal)}>
        {CONTEST_GOALS.map(g => <option key={g} value={g}>{goalLabels[g]}</option>)}</select></label>
      <label className="block">Time checkpoint<select className={control + ' block w-full'} value={checkpoint}
        onChange={e => setCheckpoint(Number(e.target.value) as CheckpointMinutes)}>
        {CHECKPOINT_MINUTES.map(m => <option key={m} value={m}>{m ? `Every ${m} minutes` : 'Off'}</option>)}</select></label>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Previously solved problems may appear. The timer continues while you visit the solver.</p>
      <div className="flex flex-wrap gap-2"><button className={button} type="button" disabled={!chosen || !choices.length || problemsLoading || problemsFailed || !!error} onClick={start}>Start timed session</button>
        <button className={button} type="button" onClick={() => setSetup(false)}>Cancel setup</button></div>
    </div>}
    {store.sessions.length > 1 && <label className="block">Session history<select className={control + ' block w-full'} value={session?.id ?? ''} onChange={e => { setSelectedId(e.target.value); setNotice(''); }}>
      {store.sessions.map(s => <option key={s.id} value={s.id}>{s.name} · {new Date(s.segments[0].start).toLocaleDateString()} · {s.status}</option>)}
    </select></label>}
    {session && <div className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
      <h4 ref={heading} tabIndex={-1} className="font-semibold">{session.name} · {session.status}</h4>
      <p aria-label="Time remaining" className="font-mono text-2xl tabular-nums">{formatTime(session.minutes * 60_000 - contestElapsed(session, now))}</p>
      <p className="text-sm">{solvedDuring} judged during session · {selfDuring} self-reported during session · {session.problems.length} problems</p>
      {session.strategy && <p className="text-sm">Strategy goal · {goalLabels[session.strategy.goal]}</p>}
      {session.status === 'running' && work && work.length >= 200 && <p className="text-sm">The time log has reached its limit. Finish this session to start a new log.</p>}
      {session.status === 'running' && session.strategy && checkpointDue > session.strategy.acknowledged && <div role="status" className="space-y-2">
        <p>Time checkpoint reached. Reconsider your next problem and remaining time.</p>
        <button className={button} type="button" onClick={acknowledge}>Acknowledge checkpoint</button>
      </div>}
      {session.status === 'finished' && <div className="space-y-2">
        <h5 className="font-semibold">Strategy review</h5>
        <p className="text-sm">{judgedUpsolves} judged after session · {reportedUpsolves} self-reported upsolves</p>
        {session.strategy ? <>
          <p className="text-sm">Tracked problem order and time. Time is recorded only while you explicitly track a problem.</p>
          {review.length ? <ol className="list-decimal space-y-1 pl-5 text-sm">{review.map(item => <li key={item.key}>
            {item.key} · {formatTime(item.milliseconds)} tracked{item.firstFocus === Infinity ? ' · no tracked visit' : ''}</li>)}</ol>
            : <p className="text-sm">No problem time or judged acceptance recorded.</p>}
          <p className="text-sm">Judged acceptance order {acceptedOrder.length ? acceptedOrder.map(item => item.key).join(' → ') : 'unavailable'}.
            {' '}Submissions within the same second may have an uncertain order.</p>
        </> : <p className="text-sm">This older session has no strategy timing. Existing results remain available below.</p>}
      </div>}
      <div className="flex flex-wrap gap-2">
        {session.status === 'running' && <button className={button} type="button" onClick={() => transition('pause')}>Pause timer</button>}
        {session.status === 'paused' && <button className={button} type="button" onClick={() => transition('resume')}>Resume timer</button>}
        {session.status !== 'finished' && <button className={button} type="button" onClick={() => transition('finish')}>Finish session</button>}
        {session.status === 'finished' && <button className={button} type="button" onClick={() => remove(session.id)}>Delete session</button>}
        {handle && onRefreshHistory && <button className={button} type="button" disabled={submissionsLoading} onClick={() => void refresh()}>Refresh submission history</button>}
      </div>
      {!handle || submissions === null || canLoadOlder || historyStale ? <p className="text-sm text-[rgb(var(--muted-foreground))]">Judged history is unavailable, stale or incomplete. No acceptance seen does not prove a problem is unsolved.</p> : null}
      {session.status === 'finished' && <h5 className="font-semibold">Upsolving review</h5>}
      <ul className="space-y-3">{session.problems.map(({ problem, topicId }) => {
        const key = reviewKey(problem);
        const evidence = session.evidence.find(e => e.key === key);
        const prior = (accepted.get(key) ?? Infinity) < Math.floor(session.segments[0].start / 1000);
        const during = !!evidence?.acceptedDuring || session.selfSolved.includes(key);
        const upsolved = !!evidence?.acceptedAfter || session.selfUpsolved.includes(key);
        const status = evidence?.acceptedDuring ? 'Judged during session' : session.selfSolved.includes(key) ? 'Self-reported during session'
          : evidence?.acceptedAfter ? 'Judged after session' : session.selfUpsolved.includes(key) ? 'Self-reported upsolved'
          : prior ? 'Accepted before session' : evidence?.attempted ? 'Attempt seen' : 'No acceptance seen';
        return <li key={key} className="space-y-2 rounded-lg border border-[rgb(var(--card-border))] p-3 text-sm">
          <a className="text-[rgb(var(--primary))] underline" href={solvePath(problem.contestId, problem.index)} target="_blank" rel="noreferrer">{problem.index} · {problem.name} (open solver in new tab)</a>
          <p>{status}</p>
          {session.status === 'running' && session.strategy && <button className={button} type="button"
            disabled={session.strategy.work.length >= 200 && !(currentWork?.end === null && currentWork.key === key)}
            onClick={() => focusProblem(currentWork?.end === null && currentWork.key === key ? null : key)}>
            {currentWork?.end === null && currentWork.key === key ? 'Stop tracking time' : 'Track time on ' + problem.index}</button>}
          {session.status !== 'finished' && !evidence?.acceptedDuring && <button className={button} type="button" onClick={() => toggleSelf(key, 'selfSolved')}>
            {session.selfSolved.includes(key) ? 'Undo self-report' : 'Mark solved locally'}</button>}
          {session.status === 'finished' && !during && <>
            <label className="block">Review topic for {problem.index}<select className={control + ' block w-full'} value={topicId ?? ''} onChange={e => setTopic(key, e.target.value)}>
              <option value="" disabled>Choose a topic</option>{PRACTICE_TOPICS.map(t => <option key={t.id} value={t.id}>{title(t.id)}</option>)}
            </select></label>
            <div className="flex flex-wrap gap-2">
              {!evidence?.acceptedAfter && <button className={button} type="button" onClick={() => toggleSelf(key, 'selfUpsolved')}>{upsolved ? 'Undo upsolve report' : 'Mark upsolved locally'}</button>}
              <button className={button} type="button" disabled={!topicId || reviewKeys.has(key)} onClick={() => topicId && onReview(problem, topicId)}>{reviewKeys.has(key) ? 'In review schedule' : 'Add to review schedule'}</button>
              <button className={button} type="button" disabled={!topicId} onClick={() => topicId && onLog(problem, topicId)}>Log in mistake journal</button>
            </div>
          </>}
        </li>;
      })}</ul>
    </div>}
  </section>;
}
