import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { WEEKLY_MINUTES, type GoalSettings, type WeeklyMinutes, pathGoal } from '@/features/practice/model/learningGoal';
import { getDiagnosticQuestions, getDiagnosticSummary, getGoalEvidenceReview, getGoalLearningPath, type DiagnosticAnswer,
  type DiagnosticQuestion, type DiagnosticResult } from '@/features/practice/model/goalLearningPath';
import type { MasteryLevel, TopicMastery } from '@/features/practice/model/mastery';

const control = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';
const action = control + ' text-sm font-medium text-[rgb(var(--primary))]';
const topicName = (id: string) => PRACTICE_TOPICS.find(topic => topic.id === id)?.title ?? id;

function GoalEditor({ goal, onSave, onCancel }: {
  goal: GoalSettings | null; onSave: (goal: GoalSettings) => boolean; onCancel: () => void;
}) {
  const baseline = useRef(JSON.stringify(goal));
  const [kind, setKind] = useState<'rating' | 'topic'>(goal?.kind ?? 'rating');
  const [rating, setRating] = useState(goal?.rating ?? 1400);
  const [topicId, setTopicId] = useState(goal?.topicId ?? 'implementation');
  const [minutes, setMinutes] = useState<WeeklyMinutes>(goal?.weeklyMinutes ?? 120);
  const [error, setError] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (baseline.current !== JSON.stringify(goal)) {
      setError('Your goal changed in another tab or device. Cancel and reopen the editor to review it.');
      return;
    }
    const saved = onSave({ kind, rating: kind === 'rating' ? rating : null,
      topicId: kind === 'topic' ? topicId : null, weeklyMinutes: minutes, updatedAt: Date.now() });
    if (!saved) { setError('Your goal could not be saved. Check browser storage and try again.'); return; }
    onCancel();
  };
  return <form onSubmit={submit} className="space-y-3">
    <label className="block">Goal type
      <select className={control + ' block w-full'} value={kind} onChange={e => setKind(e.target.value as 'rating' | 'topic')}>
        <option value="rating">Rating goal</option><option value="topic">Topic goal</option>
      </select>
    </label>
    {kind === 'rating' ? <label className="block">Target rating
      <select className={control + ' block w-full'} value={rating} onChange={e => setRating(Number(e.target.value))}>
        {Array.from({ length: 28 }, (_, i) => 800 + i * 100).map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label> : <label className="block">Target topic
      <select className={control + ' block w-full'} value={topicId} onChange={e => setTopicId(e.target.value)}>
        {PRACTICE_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
      </select>
    </label>}
    <label className="block">Weekly study time
      <select className={control + ' block w-full'} value={minutes} onChange={e => setMinutes(Number(e.target.value) as WeeklyMinutes)}>
        {WEEKLY_MINUTES.map(value => <option key={value} value={value}>{value} minutes</option>)}
      </select>
    </label>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Goals are stored in this browser and included when account training sync is enabled.</p>
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className={action} type="submit">Save goal</button>
      <button className={action} type="button" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function DiagnosticRunner({ questions, onFinish }: {
  questions: readonly DiagnosticQuestion[]; onFinish: (result: DiagnosticResult | null) => void;
}) {
  const [index, setIndex] = useState(0);
  const [selection, setSelection] = useState<number | null>(null);
  const [answers, setAnswers] = useState<DiagnosticAnswer[]>([]);
  const [checked, setChecked] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [index]);
  const question = questions[index];
  if (!question) return null;
  const finish = () => onFinish(answers.length ? { answers, completedAt: Date.now() } : null);
  return <div className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
    <h4 tabIndex={-1} ref={heading} className="font-semibold">Diagnostic question {index + 1} of {questions.length}</h4>
    <fieldset disabled={checked} className="space-y-2">
      <legend>{question.prompt}</legend>
      {question.options.map((option, i) => <label key={option} className="flex min-h-11 items-center gap-2">
        <input type="radio" name="diagnostic-answer" checked={selection === i} onChange={() => setSelection(i)} />{option}
      </label>)}
    </fieldset>
    {checked && <p role="status">{selection === question.correctIndex ? 'Correct.' : 'Review this idea.'} {question.explanation}</p>}
    <div className="flex flex-wrap gap-2">
      {!checked ? <button className={action} type="button" disabled={selection === null} onClick={() => {
        if (selection === null) return;
        setAnswers(current => [...current, { questionId: question.id, optionIndex: selection }]);
        setChecked(true);
      }}>Check answer</button> : <button className={action} type="button" onClick={() => {
        if (index + 1 === questions.length) finish();
        else { setIndex(index + 1); setSelection(null); setChecked(false); }
      }}>{index + 1 === questions.length ? 'Finish diagnostic' : 'Next question'}</button>}
      <button className={action} type="button" onClick={finish}>{answers.length ? 'Stop and save answers' : 'Exit diagnostic'}</button>
    </div>
  </div>;
}

export function GoalPathPanel({ goal, diagnostic, masteries, availableTopicIds, skippedTopicIds = [], onGoal, onDiagnostic, onOpen }: {
  goal: GoalSettings | null; diagnostic: DiagnosticResult | null; masteries: ReadonlyMap<string, TopicMastery>;
  availableTopicIds?: ReadonlySet<string>; skippedTopicIds?: readonly string[]; onGoal: (goal: GoalSettings | null) => boolean;
  onDiagnostic: (result: DiagnosticResult | null) => boolean; onOpen: (id: string, level: MasteryLevel) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [questions, setQuestions] = useState<DiagnosticQuestion[] | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState('');
  const startRef = useRef<HTMLButtonElement>(null);
  const steps = goal ? getGoalLearningPath({ goal: pathGoal(goal), masteries, diagnostic, availableTopicIds, skipped: skippedTopicIds }) : [];
  const next = steps.find(step => step.ready && step.available) ?? steps.find(step => step.ready);
  const evidenceReview = goal && steps.length === 0
    ? getGoalEvidenceReview({ goal: pathGoal(goal), masteries, diagnostic, availableTopicIds, skipped: skippedTopicIds }) : null;
  const summary = diagnostic ? getDiagnosticSummary(diagnostic.answers) : null;
  const weeklyCount = goal ? Math.max(1, Math.floor(goal.weeklyMinutes / 30)) : 0;
  return <section aria-labelledby="goal-path-title" className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5">
    <h3 id="goal-path-title" className="font-display text-xl font-semibold">Your learning goal</h3>
    {editing ? <GoalEditor goal={goal} onSave={onGoal} onCancel={() => setEditing(false)} /> : <>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">{goal
        ? (goal.kind === 'rating' ? 'Rating goal ' + goal.rating : 'Topic goal ' + topicName(goal.topicId!)) + ' · ' + goal.weeklyMinutes + ' minutes per week'
        : 'Set a goal for a weekly path, or continue with the guided topics below.'}</p>
      <div className="flex flex-wrap gap-2">
        <button className={action} type="button" onClick={() => setEditing(true)}>{goal ? 'Edit goal' : 'Set learning goal'}</button>
        {goal && !questions && <button ref={startRef} className={action} type="button" onClick={() => {
          setMessage(''); setQuestions(getDiagnosticQuestions(pathGoal(goal), diagnostic));
        }}>{diagnostic ? 'Retake diagnostic' : 'Start optional diagnostic'}</button>}
        {goal && <button className={action} type="button" onClick={() => setConfirmClear(true)}>Remove goal</button>}
      </div>
      {confirmClear && <div className="space-y-2"><p>Remove your goal and local diagnostic results?</p>
        <button className={action} type="button" onClick={() => {
          if (onGoal(null)) { onDiagnostic(null); setQuestions(null); setConfirmClear(false); }
        }}>Confirm removal</button>{' '}
        <button className={action} type="button" onClick={() => setConfirmClear(false)}>Cancel</button></div>}
    </>}
    {questions && <DiagnosticRunner questions={questions} onFinish={result => {
      if (result && !onDiagnostic(result)) { setMessage('Diagnostic results could not be saved.'); return; }
      setQuestions(null); setMessage(result ? 'Diagnostic results saved in this browser.' : 'Diagnostic closed.');
      requestAnimationFrame(() => startRef.current?.focus());
    }} />}
    {message && <p role="status">{message}</p>}
    {goal && !questions && summary && <p className="text-sm">Last diagnostic · {summary.correct} of {summary.answered} correct · {summary.confidence} confidence. Results stay in this browser.</p>}
    {goal && <>
      {!availableTopicIds && <p className="text-xs text-[rgb(var(--muted-foreground))]">Problem availability is checked when you open each topic.</p>}
      {next ? <><button className={action} type="button" onClick={() => onOpen(next.topicId, next.level)}>Study next · {topicName(next.topicId)}</button>
        {!next.available && <p className="text-sm">Matching problems are unavailable. You can still study the lesson.</p>}</>
        : <p role="status">{steps.length ? 'Review the prerequisite steps below.' : 'Practice milestones for this goal are recorded. You can review a topic or choose a new goal.'}</p>}
      {evidenceReview && <div className="space-y-2 text-sm">
        <p>Some practice is self-reported. Try a problem you have not seen to check your understanding. Loaded history may be incomplete.</p>
        <button className={action} type="button" onClick={() => onOpen(evidenceReview.topicId, evidenceReview.level)}>
          Review {topicName(evidenceReview.topicId)} practice
        </button>
      </div>}
      <h4 className="font-semibold">This week’s suggested steps</h4>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Each step is a suggested 30 minute study block. Repeat a topic as needed.</p>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {steps.slice(0, weeklyCount).map(step => <li key={step.topicId}>
          <button className={action} type="button" onClick={() => onOpen(step.topicId, step.level)}>{topicName(step.topicId)} · {step.level}</button>
          <p>{step.reason}{availableTopicIds && !step.available ? ' No matching practice problems are currently available.' : ''}</p>
        </li>)}
      </ol>
      {steps.length > weeklyCount && <details><summary className="cursor-pointer">Remaining path ({steps.length - weeklyCount})</summary>
        <ol className="list-decimal space-y-2 pl-5 text-sm" start={weeklyCount + 1}>
          {steps.slice(weeklyCount).map(step => <li key={step.topicId}><button className={action} type="button"
            onClick={() => onOpen(step.topicId, step.level)}>{topicName(step.topicId)} · {step.level}</button><p>{step.reason}</p></li>)}
        </ol></details>}
    </>}
  </section>;
}
