import type { MouseEvent } from 'react';
import { requestSolveNavigation, solvePath } from '@/app/navigation';
import { Button } from '@/shared/components/ui/Button';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import type { DailyPlan } from '@/features/practice/model/trainingStore';
import { nextTrainingTask } from '@/features/practice/model/practiceHome';
import type { MasteryLevel } from '@/features/practice/model/mastery';

interface Props {
  plan: DailyPlan;
  started: boolean;
  completed: readonly string[];
  canStart: boolean;
  onStart: () => void;
  onLesson: (topicId: string, level: MasteryLevel) => void;
}

function focusTask(id?: string) {
  const element = document.getElementById(id ? 'training-task-' + id : 'daily-training-title');
  element?.focus();
  element?.scrollIntoView?.({ block: 'center' });
}

export function PracticeHome({ plan, started, completed, canStart, onStart, onLesson }: Props) {
  const next = started ? nextTrainingTask(plan, completed) : undefined;
  const topic = PRACTICE_TOPICS.find(item => item.id === (next?.topicId ?? plan.topicId));
  const count = plan.tasks.filter(task => completed.includes(task.id)).length;
  const openProblem = (event: MouseEvent<HTMLAnchorElement>, contestId: number, index: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestSolveNavigation(contestId, index);
  };
  return <section aria-labelledby="practice-home-title" className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <p className="text-sm font-medium text-[rgb(var(--primary))]">Your next action</p>
    <h2 id="practice-home-title" className="font-display text-2xl font-semibold text-[rgb(var(--foreground))]">
      {!started ? 'Start today’s session' : !next ? 'Today’s session is complete' : next.kind === 'study' ? `Study ${topic?.title ?? 'the next lesson'}`
        : next.kind === 'review' ? `Review ${next.problem?.name ?? 'a problem'}` : `Solve ${next.problem?.name ?? 'a problem'}`}
    </h2>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">
      {!started ? `${plan.minutes} minutes · ${topic?.title ?? 'Selected topic'}. Start to save this checklist.`
        : `${count} of ${plan.tasks.length} tasks complete${next ? ` · ${next.minutes} min` : ''}.`}
    </p>
    {next && <p className="text-sm">{next.reason}</p>}
    {!started && <Button type="button" disabled={!canStart} onClick={onStart}>Start today’s plan</Button>}
    {!started && !canStart && <p role="status" className="text-sm">Waiting for practice data. You can still open the lesson.</p>}
    {started && next?.kind === 'study' && <Button type="button" onClick={() => onLesson(next.topicId, next.level)}>Continue lesson</Button>}
    {started && next?.kind === 'review' && <Button type="button" onClick={() => focusTask(next.id)}>Continue review</Button>}
    {started && next && (next.kind === 'practice' || next.kind === 'stretch') && next.problem &&
      <a href={solvePath(next.problem.contestId, next.problem.index)} onClick={event => openProblem(event, next.problem!.contestId, next.problem!.index)}
        className="inline-flex min-h-11 items-center font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">Continue solving</a>}
    {started && !next && <Button type="button" variant="outline" onClick={() => focusTask()}>Review today’s plan</Button>}
    {!started && <button type="button" className="ml-3 min-h-11 text-sm text-[rgb(var(--primary))] underline" onClick={() => onLesson(plan.topicId, plan.level)}>Open lesson</button>}
  </section>;
}
