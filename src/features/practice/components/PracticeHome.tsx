import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { requestSolveNavigation, solvePath } from '@/app/navigation';
import { Button } from '@/shared/components/ui/Button';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import type { DailyPlan } from '@/features/practice/model/trainingStore';
import { nextTrainingTask } from '@/features/practice/model/practiceHome';
import type { MasteryLevel } from '@/features/practice/model/mastery';
import type { CompletionContinuation } from '@/features/practice/model/returnPractice';

interface Props {
  plan: DailyPlan;
  started: boolean;
  completed: readonly string[];
  canStart: boolean;
  lessonOnlyAvailable?: boolean;
  canUpgrade?: boolean;
  blockedReason?: string;
  experimentGuidance?: boolean;
  onExperimentExposure?: () => void;
  continuation?: CompletionContinuation | null;
  continuationUnavailable?: boolean;
  partialHistory?: boolean;
  onStartLessonOnly?: () => void;
  onStart: () => void;
  onLesson: (topicId: string, level: MasteryLevel) => void;
  onComplete: (id: string) => boolean;
}

function focusTask(id?: string) {
  const element = document.getElementById(id ? 'training-task-' + id : 'daily-training-title');
  element?.focus();
  element?.scrollIntoView?.({ block: 'center' });
}

export function PracticeHome({ plan, started, completed, canStart, lessonOnlyAvailable = false, canUpgrade = false, blockedReason, experimentGuidance = false, onExperimentExposure, continuation, continuationUnavailable = false, partialHistory = false, onStartLessonOnly, onStart, onLesson, onComplete }: Props) {
  const next = started ? nextTrainingTask(plan, completed) : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null);
  const focusAfter = useRef<string | null>(null);
  const [error, setError] = useState('');
  const topic = PRACTICE_TOPICS.find(item => item.id === (next?.topicId ?? plan.topicId));
  const count = plan.tasks.filter(task => completed.includes(task.id)).length;
  useEffect(() => {
    if (!onExperimentExposure || !section.current || typeof IntersectionObserver === 'undefined') return;
    let visible = false;
    const report = () => { if (visible && document.visibilityState === 'visible') onExperimentExposure(); };
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.1);
      report();
    }, { threshold: 0.1 });
    observer.observe(section.current);
    document.addEventListener('visibilitychange', report);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', report); };
  }, [onExperimentExposure]);
  useEffect(() => {
    if (focusAfter.current && focusAfter.current !== next?.id) {
      focusAfter.current = null;
      heading.current?.focus();
    }
  }, [next?.id]);
  function complete() {
    if (!next || next.kind === 'review') return;
    focusAfter.current = next.id;
    setError('');
    if (!onComplete(next.id)) {
      focusAfter.current = null;
      setError('The checklist could not be confirmed. Check the current plan and browser storage.');
    }
  }
  const openProblem = (event: MouseEvent<HTMLAnchorElement>, contestId: number, index: string, topicId: string, level: MasteryLevel) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestSolveNavigation(contestId, index, topicId, 'home', level);
  };
  return <section ref={section} aria-labelledby="practice-home-title" onFocusCapture={onExperimentExposure} onClickCapture={onExperimentExposure}
    className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <p className="text-sm font-medium text-[rgb(var(--primary))]">Your next action</p>
    <h2 ref={heading} id="practice-home-title" tabIndex={-1} className="font-display text-2xl font-semibold text-[rgb(var(--foreground))]">
      {!started ? 'Start today’s session' : !next ? 'Today’s session is complete' : next.kind === 'study' ? `Study ${topic?.title ?? 'the next lesson'}`
        : next.kind === 'review' ? `Review ${next.problem?.name ?? 'a problem'}` : `Solve ${next.problem?.name ?? 'a problem'}`}
    </h2>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">
      {!started ? `${plan.minutes} minutes · ${topic?.title ?? 'Selected topic'}. Start to save this checklist.`
        : `${count} of ${plan.tasks.length} tasks complete${next ? ` · ${next.minutes} min` : ''}.`}
    </p>
    {!started && plan.tasks[0] && <p className="text-sm">{plan.tasks[0].reason}</p>}
    {next && <p className="text-sm">{next.reason}</p>}
    {!started && experimentGuidance && <ol aria-label="Session steps" className="list-decimal space-y-1 pl-5 text-sm">
      <li>Read the guided lesson.</li>
      <li>Solve the recommended problem.</li>
      <li>Review what you learned and mark the checklist.</li>
    </ol>}
    {!started && <Button type="button" disabled={!canStart} onClick={onStart}>Start today’s plan</Button>}
    {!started && !canStart && <p role="status" className="text-sm">{blockedReason ?? 'Waiting for practice data. You can still open the lesson.'}</p>}
    {!started && lessonOnlyAvailable && onStartLessonOnly && <div className="space-y-1">
      <Button type="button" variant="outline" onClick={onStartLessonOnly}>Start lesson-only session</Button>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">This checklist contains the lesson only. You can rebuild it when problems are available.</p>
    </div>}
    {started && next?.kind === 'study' && <Button type="button" onClick={() => onLesson(next.topicId, next.level)}>Continue lesson</Button>}
    {started && next?.kind === 'review' && <Button type="button" onClick={() => focusTask(next.id)}>Continue review</Button>}
    {started && next && (next.kind === 'practice' || next.kind === 'stretch') && next.problem &&
      <a href={solvePath(next.problem.contestId, next.problem.index, next.topicId, 'home', next.level)} onClick={event => openProblem(event, next.problem!.contestId, next.problem!.index, next.topicId, next.level)}
        className="inline-flex min-h-11 items-center font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">Continue solving</a>}
    {started && next && next.kind !== 'review' && <div className="space-y-1">
      <Button type="button" variant="outline" onClick={complete}>
        {next.kind === 'study' ? 'Mark study task done' : 'Mark practice task done'}
      </Button>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Updates the checklist only. Codeforces verdicts and mastery remain separate.</p>
    </div>}
    {error && <p role="alert" className="text-sm text-[rgb(var(--destructive-text))]">{error}</p>}
    {started && canUpgrade && <div className="space-y-1">
      <p className="text-sm">Matching problems are available. Rebuilding replaces the current checklist.</p>
      <Button type="button" variant="outline" onClick={() => focusTask()}>Review plan options</Button>
    </div>}
    {started && !next && continuation && <div className="space-y-1">
      <p className="text-sm">Another {PRACTICE_TOPICS.find(item => item.id === continuation.topicId)?.title} problem · {continuation.level} · Target {continuation.target.toLocaleString()}.</p>
      <a href={solvePath(continuation.problem.contestId, continuation.problem.index, continuation.topicId, 'home', continuation.level)}
        onClick={event => openProblem(event, continuation.problem.contestId, continuation.problem.index, continuation.topicId, continuation.level)}
        className="inline-flex min-h-11 items-center font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
        Continue with another problem
      </a>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">{continuation.problem.contestId}{continuation.problem.index}. {continuation.problem.name}</p>
      {partialHistory && <p className="text-xs text-[rgb(var(--muted-foreground))]">Only loaded Codeforces history was checked. This problem may already be solved.</p>}
    </div>}
    {started && !next && !continuation && continuationUnavailable && <p className="text-sm text-[rgb(var(--muted-foreground))]">
      Additional suggestions are unavailable until problem data and profile history are ready.
    </p>}
    {started && !next && !continuation && topic && <div className="space-y-1">
      <Button type="button" onClick={() => onLesson(plan.topicId, plan.level)}>Open {topic.title} lesson</Button>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Opens the saved plan’s topic and level. Your target and checklist stay unchanged.</p>
    </div>}
    {started && !next && <Button type="button" variant="outline" onClick={() => focusTask()}>Review today’s plan</Button>}
    {!started && <button type="button" className="ml-3 min-h-11 text-sm text-[rgb(var(--primary))] underline" onClick={() => onLesson(plan.topicId, plan.level)}>Open lesson</button>}
  </section>;
}
