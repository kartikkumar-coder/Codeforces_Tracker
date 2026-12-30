import { useEffect, useId, useRef, useState } from 'react';
import {
  checkpointNextDue, checkpointStorageKey, legacyCheckpointStorageKey, getCheckpointQuestions, readCheckpoint, saveCheckpoint,
  selectCheckpointSession, type CheckpointProgress, type CheckpointQuestion, type CheckpointSession,
} from '@/features/practice/model/topicCheckpoint';

interface TopicRecallCheckpointProps {
  topicId: string;
  learningKey: string;
  onReview: () => void;
  onPractice: () => void;
}

const action = 'min-h-11 rounded-lg px-3 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50';

function dueLabel(time: number): string {
  const date = new Date(time);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'a later date';
}

/** Topic-level recall practice, kept separate from judged mastery and difficulty settings. */
export default function TopicRecallCheckpoint({ topicId, learningKey, onReview, onPractice }: TopicRecallCheckpointProps) {
  const key = checkpointStorageKey(learningKey, topicId);
  const [initial] = useState(() => readCheckpoint(key));
  const [progress, setProgress] = useState<CheckpointProgress | null>(initial.progress);
  const [error, setError] = useState(initial.error);
  const [now, setNow] = useState(Date.now);
  const [mode, setMode] = useState<'idle' | 'question' | 'result'>('idle');
  const [session, setSession] = useState<CheckpointSession | null>(null);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [correct, setCorrect] = useState(0);
  const [missed, setMissed] = useState<CheckpointQuestion[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const previousMode = useRef(mode);
  const id = useId();
  const questions = getCheckpointQuestions(topicId, session?.variant ?? 'A');
  const question = questions[index];
  const due = checkpointNextDue(progress);
  const isDue = due !== null && now >= due;

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    window.addEventListener('focus', refresh);
    const timeout = due !== null && due > Date.now()
      ? window.setTimeout(refresh, Math.min(due - Date.now(), 2_147_483_647)) : undefined;
    return () => { window.removeEventListener('focus', refresh); if (timeout !== undefined) window.clearTimeout(timeout); };
  }, [due, now]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== legacyCheckpointStorageKey(learningKey, topicId) && event.key !== null) return;
      const saved = readCheckpoint(key);
      if (!saved.error) setProgress(saved.progress);
      setError(saved.error);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key, learningKey, topicId]);

  useEffect(() => {
    if (mode !== 'idle') heading.current?.focus();
    else if (previousMode.current !== 'idle') startButton.current?.focus();
    previousMode.current = mode;
  }, [mode, index]);

  const start = () => {
    setSession(selectCheckpointSession(progress, Date.now()));
    setIndex(0); setChoice(null); setChecked(false); setCorrect(0); setMissed([]); setMode('question');
  };
  const finish = () => {
    if (!session) return;
    const result = saveCheckpoint(key, progress, correct, Date.now(), session);
    setProgress(result.progress); setError(result.error); setNow(Date.now()); setMode('result');
  };

  if (!questions.length) return null;
  return <section aria-labelledby={id + '-title'} className="space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-4 sm:p-5">
    <h5 id={id + '-title'} className="text-lg font-semibold">Topic recall checkpoint</h5>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">
      Test the core idea, apply it, and check a boundary. This optional three-question check stays in this browser and never changes your mastery or target.
    </p>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {mode === 'idle' && <>
      {progress && <p className="text-sm">
        Last check · {progress.lastCorrect} of 3 correct · <time dateTime={new Date(progress.lastAttemptAt).toISOString()}>{dueLabel(progress.lastAttemptAt)}</time>.{' '}
        {due === null ? 'Review the guide and try again.' : isDue ? 'Your repeat check is due.'
          : 'Next repeat check ' + dueLabel(due) + '.'}
      </p>}
      {progress?.legacy && <p className="text-xs text-[rgb(var(--muted-foreground))]">
        Earlier checks used the original questions. Due repeats now use a different question set.
      </p>}
      <button ref={startButton} type="button" className={action} onClick={start}>{progress ? 'Take checkpoint again' : 'Start checkpoint'}</button>
    </>}
    {mode === 'question' && question && <div className="space-y-3">
      <h6 ref={heading} tabIndex={-1} className="font-semibold">Question {index + 1} of {questions.length}</h6>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">
        {session?.kind === 'spaced' ? 'Spaced retrieval · alternate question set' : session?.kind === 'retry' ? 'Review practice' : 'First check'}
      </p>
      <fieldset disabled={checked} className="space-y-1">
        <legend>{question.prompt}</legend>
        {question.options.map((option, i) => <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2">
          <input type="radio" name={id + '-answer'} checked={choice === i} onChange={() => setChoice(i)} />
          <span>{option}</span>
        </label>)}
      </fieldset>
      {checked && <p role="status"><strong>{choice === question.correctIndex ? 'Correct.' : 'Review this idea.'}</strong> {question.explanation}</p>}
      <div className="flex flex-wrap gap-2">
        {!checked ? <button type="button" className={action} disabled={choice === null} onClick={() => {
          if (choice === null) return;
          setCorrect(n => n + Number(choice === question.correctIndex));
          if (choice !== question.correctIndex) setMissed(items => [...items, question]);
          setChecked(true);
        }}>Check answer</button> : <button type="button" className={action} onClick={() => {
          if (index === questions.length - 1) finish();
          else { setIndex(index + 1); setChoice(null); setChecked(false); }
        }}>{index === questions.length - 1 ? 'Finish checkpoint' : 'Next question'}</button>}
        <button type="button" className={action} onClick={() => setMode('idle')}>Exit checkpoint</button>
      </div>
    </div>}
    {mode === 'result' && <div className="space-y-2">
      <h6 ref={heading} tabIndex={-1} className="font-semibold">Checkpoint result · {correct} of 3 correct</h6>
      <p>{correct < 3 ? 'Review the missed ideas in the study guide, then try the checkpoint again.'
        : isDue ? 'Apply the idea in a problem. Your repeat check is due.'
          : progress?.lastRecallAt != null ? 'Apply the idea in a problem and return on the next review date.'
            : 'Apply the idea in a problem, then repeat the check after 24 hours.'}</p>
      {due !== null && <p className="text-sm text-[rgb(var(--muted-foreground))]">Next repeat check · {dueLabel(due)}</p>}
      {missed.length > 0 && <ul className="list-disc space-y-2 pl-5 text-sm" aria-label="Ideas to review">
        {missed.map(item => <li key={item.prompt}><strong>{item.prompt}</strong> {item.explanation}</li>)}
      </ul>}
      <div className="flex flex-wrap gap-2">
        {correct < 3 ? <button type="button" className={action} onClick={onReview}>Review study guide</button>
          : <button type="button" className={action} onClick={onPractice}>Apply in practice</button>}
        <button type="button" className={action} onClick={start}>Try again</button>
        <button type="button" className={action} onClick={() => setMode('idle')}>Close result</button>
      </div>
    </div>}
    <p className="text-xs text-[rgb(var(--muted-foreground))]">
      Due repeats alternate between two question sets. Early retries do not advance the review schedule. Use fresh problems to verify independent application.
    </p>
  </section>;
}
