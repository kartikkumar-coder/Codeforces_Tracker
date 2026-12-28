import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { dueReviews, reviewKey, type ReviewCard, type ReviewGrade, type ReviewProblem, type ReviewScheduleAction } from '@/features/practice/model/reviewScheduler';
import { ReviewRecall } from '@/features/practice/components/ReviewRecall';
import type { CFProblem, CFSubmission } from '@/shared/types';
import type { DailyPlan, TrainingMinutes } from '@/features/practice/model/trainingStore';
import type { MasteryLevel } from '@/features/practice/model/mastery';
import { masteryTarget } from '@/features/practice/model/mastery';
import { requestSolveNavigation, solvePath } from '@/app/navigation';

interface Props {
  plan: DailyPlan;
  started: boolean;
  canStart: boolean;
  changed: boolean;
  minutes: TrainingMinutes;
  cards: readonly ReviewCard[];
  now: number;
  completed: readonly string[];
  automatic: readonly string[];
  onMinutes: (minutes: TrainingMinutes) => void;
  onStart: () => void;
  onToggle: (id: string) => void;
  onLesson: (topicId: string, level: MasteryLevel) => void;
  onGrade: (key: string, grade: ReviewGrade, revision: number, dueAt: number) => boolean;
  onRemove: (key: string, revision: number) => boolean;
  problems?: readonly CFProblem[];
  submissions?: readonly CFSubmission[] | null;
  onSchedule?: (key: string, action: ReviewScheduleAction, revision: number) => boolean;
}

function ProblemLink({ problem, topicId, returnTo, level }: { problem: ReviewProblem; topicId: string; returnTo: 'plan' | 'queue'; level?: MasteryLevel }) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestSolveNavigation(problem.contestId, problem.index, topicId, returnTo, level);
  };
  return <a href={solvePath(problem.contestId, problem.index, topicId, returnTo, level)} onClick={open} target="_blank" rel="noreferrer"
    className="font-medium text-[rgb(var(--primary))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
    {problem.contestId}{problem.index}. {problem.name}
  </a>;
}

function Grades({ card, onGrade }: { card: ReviewCard; onGrade: Props['onGrade'] }) {
  const grades: ReviewGrade[] = ['again', 'hard', 'good', 'easy'];
  return <div role="group" aria-label={'Rate review of ' + card.problem.contestId + card.problem.index} className="flex flex-wrap gap-2">
    {grades.map(grade => <Button key={grade} type="button" variant="outline" size="sm" className="min-h-11 capitalize"
      onClick={() => onGrade(reviewKey(card.problem), grade, card.revision, card.dueAt)}>{grade[0].toUpperCase() + grade.slice(1)}</Button>)}
  </div>;
}

export function TrainingDashboard({ plan, started, canStart, changed, minutes, cards, now, completed, automatic,
  onMinutes, onStart, onToggle, onLesson, onGrade, onRemove, problems, submissions, onSchedule }: Props) {
  const [view, setView] = useState<'due' | 'scheduled' | 'paused'>('due');
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const [removeKey, setRemoveKey] = useState<string | null>(null);
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  const [reviewError, setReviewError] = useState<{ key: string; origin: 'plan' | 'queue' } | null>(null);
  const [notice, setNotice] = useState('');
  const focusDestination = useRef<string | null>(null);
  const queueHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const destination = focusDestination.current;
    if (!destination) return;
    focusDestination.current = null;
    const element = destination === 'queue' ? queueHeading.current : document.getElementById(destination);
    element?.focus();
    element?.scrollIntoView?.({ block: 'nearest' });
  });
  function reviewAction(key: string, origin: 'plan' | 'queue', message: string, action: () => boolean) {
    if (!action()) {
      setNotice('');
      setReviewError({ key, origin });
      return false;
    }
    setReviewError(null);
    focusDestination.current = 'queue';
    setNotice(message);
    return true;
  }
  const gradeFor = (origin: 'plan' | 'queue'): Props['onGrade'] => (key, grade, revision, dueAt) =>
    reviewAction(key, origin, `${key} review recorded.`, () => onGrade(key, grade, revision, dueAt));
  const errorFor = (key: string, origin: 'plan' | 'queue') => reviewError?.key === key && reviewError.origin === origin
    ? <p role="alert" className="text-sm text-[rgb(var(--destructive-text))]">This review change could not be confirmed. Check browser storage or refresh the review and try again.</p> : null;
  const topic = PRACTICE_TOPICS.find(item => item.id === plan.topicId);
  const levelTarget = plan.effectiveTarget ?? (topic ? masteryTarget(topic, plan.level, plan.target) : plan.target);
  const due = dueReviews(cards, now);
  const scheduled = cards.filter(card => card.pausedAt == null && card.dueAt > now).sort((a, b) => a.dueAt - b.dueAt);
  const paused = cards.filter(card => card.pausedAt != null).sort((a, b) => a.dueAt - b.dueAt);
  const visible = view === 'scheduled' ? scheduled : view === 'paused' ? paused : showAll ? due : due.slice(0, 5);
  const pages = Math.max(1, Math.ceil(visible.length / 8));
  const currentPage = Math.min(page, pages - 1);
  const hasInlineError = !reviewError || (reviewError.origin === 'queue'
    ? visible.slice(currentPage * 8, currentPage * 8 + 8).some(card => reviewKey(card.problem) === reviewError.key)
    : plan.tasks.some(task => task.kind === 'review' && task.problem && reviewKey(task.problem) === reviewError.key
      && cards.some(card => reviewKey(card.problem) === reviewError.key)));
  useEffect(() => {
    if (reviewError && !hasInlineError) queueHeading.current?.focus();
  }, [reviewError, hasInlineError]);
  const completedCount = plan.tasks.filter(task => completed.includes(task.id)).length;
  return <div className="space-y-5">
    <section aria-labelledby="daily-training-title" className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h2 id="daily-training-title" tabIndex={-1} className="font-display text-2xl font-semibold text-[rgb(var(--foreground))]">Today’s training plan</h2>
          <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">A focused session for your selected topic and difficulty.</p></div>
        <label className="text-sm font-medium">Session length
          <select value={minutes} onChange={event => onMinutes(Number(event.target.value) as TrainingMinutes)}
            className="mt-1 block min-h-11 rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3">
            {[30, 60, 90].map(value => <option key={value} value={value}>{value} minutes</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">
        {topic?.title} · {plan.level} · Target {levelTarget.toLocaleString()}{levelTarget !== plan.target ? ` (preference ${plan.target.toLocaleString()})` : ''} · {plan.minutes} min budget
      </p>
      {started && <p role="status" className="text-sm font-medium">{completedCount} of {plan.tasks.length} tasks complete</p>}
      {started && changed && <p className="text-sm text-[rgb(var(--warning-text))]">Your settings changed or matching problems became available. Rebuild to replace today’s checklist.</p>}
      <ol className="space-y-3">{plan.tasks.map(task => {
        const done = completed.includes(task.id);
        const card = task.kind === 'review' && task.problem ? cards.find(item => reviewKey(item.problem) === reviewKey(task.problem!)) : undefined;
        return <li key={task.id} id={'training-task-' + task.id} tabIndex={-1} className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
          <p className="text-sm font-semibold capitalize text-[rgb(var(--foreground))]">{task.kind} · {task.minutes} min{started && done ? ' · Complete' : ''}</p>
          {task.problem && <ProblemLink problem={task.problem} topicId={task.topicId} returnTo="plan" level={task.level} />}
          <p className="text-sm text-[rgb(var(--muted-foreground))]">{task.reason}</p>
          {task.kind === 'study' && <Button type="button" variant="outline" size="sm" onClick={() => onLesson(task.topicId, task.level)}>Go to lesson</Button>}
          {started && !done && card && <Grades card={card} onGrade={gradeFor('plan')} />}
          {card && errorFor(reviewKey(card.problem), 'plan')}
          {started && !automatic.includes(task.id) && (!card || done) && <Button type="button" variant="ghost" size="sm"
            onClick={() => onToggle(task.id)}>{done ? 'Undo done' : 'Mark done'}</Button>}
        </li>;
      })}</ol>
      {(!started || changed) && (confirmRebuild && started ? <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">Replace today’s checklist and its manual completion marks?</span>
        <Button type="button" disabled={!canStart} onClick={() => { onStart(); setConfirmRebuild(false); }}>Confirm rebuild</Button>
        <Button type="button" variant="outline" onClick={() => setConfirmRebuild(false)}>Cancel</Button>
      </div> : <Button type="button" disabled={!canStart} onClick={() => started ? setConfirmRebuild(true) : onStart()}>{started ? 'Rebuild today’s plan' : 'Start today’s plan'}</Button>)}
      {!canStart && <p className="text-sm text-[rgb(var(--muted-foreground))]">Full plans need matching problems and loaded profile history. Check the problem status above or start a lesson-only session when available.</p>}
    </section>

    <section aria-labelledby="review-queue-title" className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
      <div><h2 ref={queueHeading} tabIndex={-1} id="review-queue-title" className="text-xl font-semibold">Spaced review</h2>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{due.length} due · {scheduled.length} scheduled · {paused.length} paused. Recall the approach, then rate how well you remembered it.</p></div>
      <p role="status" aria-live="polite" className="text-sm">{notice}</p>
      {!hasInlineError && <p role="alert" className="text-sm text-[rgb(var(--destructive-text))]">This review changed or could not be confirmed. Check browser storage and try again.</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Review queue view">
        {([['due', 'Due now'], ['scheduled', 'Scheduled'], ['paused', 'Paused']] as const).map(([value, label]) =>
          <Button key={value} type="button" variant={view === value ? 'secondary' : 'outline'} aria-pressed={view === value}
            onClick={() => { setView(value); setPage(0); setRemoveKey(null); setReviewError(null); }}>{label}</Button>)}
      </div>
      {view === 'due' && due.length > 5 && <Button type="button" variant="outline" onClick={() => { setShowAll(!showAll); setPage(0); }}>
        {showAll ? 'Show manageable queue' : `Show all ${due.length} due reviews`}</Button>}
      {visible.length === 0 && <p className="text-sm text-[rgb(var(--muted-foreground))]">{view === 'scheduled' ? 'No future reviews scheduled.' : view === 'paused' ? 'No paused reviews.' : 'No reviews due. Recently accepted or manually added problems appear here when due.'}</p>}
      <ul className="space-y-3">{visible.slice(currentPage * 8, currentPage * 8 + 8).map(card => {
        const key = reviewKey(card.problem);
        return <li key={key} className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
          <ProblemLink problem={card.problem} topicId={card.topicId} returnTo="queue" />
          <p className="text-sm text-[rgb(var(--muted-foreground))]">{card.source === 'accepted' ? 'Codeforces accepted' : card.source === 'self-reported' ? 'Self-reported practice' : 'Added manually'} · Due {new Date(card.dueAt).toLocaleString()}</p>
          {view !== 'paused' && <>
            <ReviewRecall key={key + ':' + card.revision} card={card} problems={problems} submissions={submissions}
              renderProblem={problem => <ProblemLink problem={problem} topicId={card.topicId} returnTo="queue" />} />
            <Grades card={card} onGrade={gradeFor('queue')} />
          </>}
          {onSchedule && <div className="flex flex-wrap gap-2" role="group" aria-label={'Schedule review of ' + key}>
            {view === 'paused' ? <Button type="button" variant="outline" onClick={() => reviewAction(key, 'queue', `${key} review resumed.`, () => onSchedule(key, { type: 'resume' }, card.revision))}>Resume review</Button>
              : <Button type="button" variant="outline" onClick={() => reviewAction(key, 'queue', `${key} review paused.`, () => onSchedule(key, { type: 'pause' }, card.revision))}>Pause review</Button>}
            {([1, 3, 7] as const).map(days => <Button key={days} type="button" variant="outline"
              onClick={() => reviewAction(key, 'queue', `${key} review rescheduled.`, () => onSchedule(key, { type: 'reschedule', days }, card.revision))}>Reschedule in {days} {days === 1 ? 'day' : 'days'}</Button>)}
          </div>}
          {removeKey === key ? <div className="flex flex-wrap items-center gap-2"><span className="text-sm">Remove this review?</span>
            <Button id={'confirm-review-remove-' + key} type="button" variant="outline" size="sm" onClick={() => {
              if (reviewAction(key, 'queue', `${key} review removed.`, () => onRemove(key, card.revision))) setRemoveKey(null);
            }}>Confirm removal</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => { focusDestination.current = 'review-remove-' + key; setRemoveKey(null); }}>Cancel</Button></div>
            : <button id={'review-remove-' + key} type="button" className="min-h-11 text-sm text-[rgb(var(--primary))] underline" onClick={() => {
              focusDestination.current = 'confirm-review-remove-' + key; setRemoveKey(key);
            }}>Remove review</button>}
          {errorFor(key, 'queue')}
        </li>;
      })}</ul>
      {pages > 1 && <nav aria-label="Review pages" className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
        <span className="text-sm">Page {currentPage + 1} of {pages}</span>
        <Button type="button" variant="outline" disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>Next</Button>
      </nav>}
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Again resets to 1 day. Hard keeps the interval. Good and Easy move forward through 1, 3, 7, 14, 30, 60 and 90 days.</p>
    </section>
  </div>;
}
