import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { requestSolveNavigation, solvePath } from '@/app/navigation';
import { Button } from '@/shared/components/ui/Button';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { lastPracticeActivity, localDayDistance, returnPracticeTask, returnReview, type CompletionContinuation, type ReturnReviewOrder } from '@/features/practice/model/returnPractice';
import { reviewKey, type ReviewGrade, type ReviewProblem } from '@/features/practice/model/reviewScheduler';
import type { MasteryLevel } from '@/features/practice/model/mastery';
import type { DailyPlan, TrainingState } from '@/features/practice/model/trainingStore';
import { ReviewRecall } from '@/features/practice/components/ReviewRecall';
import type { CFSubmission } from '@/shared/types';

interface Props {
  training: TrainingState;
  plan: DailyPlan;
  completed: readonly string[];
  submissions: readonly CFSubmission[] | null;
  now: number;
  canUsePreview: boolean;
  continuation?: CompletionContinuation | null;
  continuationUnavailable?: boolean;
  partialHistory?: boolean;
  onLesson: (topicId: string, level: MasteryLevel) => void;
  onGrade: (key: string, grade: ReviewGrade, revision: number, dueAt: number) => boolean;
}

function ProblemLink({ problem, topicId, level, returnTo = 'review' }: { problem: ReviewProblem; topicId?: string; level?: MasteryLevel; returnTo?: 'home' | 'review' }) {
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestSolveNavigation(problem.contestId, problem.index, topicId, returnTo, level);
  }
  return <a href={solvePath(problem.contestId, problem.index, topicId, returnTo, level)} onClick={open}
    className="font-medium text-[rgb(var(--primary))] underline underline-offset-4">
    {problem.contestId}{problem.index}. {problem.name}
  </a>;
}

/** A temporary session view. Only an explicit grade changes the existing schedule. */
export function ReturnPracticePanel({ training, plan, completed, submissions, now, canUsePreview, continuation, continuationUnavailable = false, partialHistory = false, onLesson, onGrade }: Props) {
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<ReturnReviewOrder>('oldest');
  const [selection, setSelection] = useState<{ key: string; revision: number; dueAt: number } | null>(null);
  const [rated, setRated] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const focus = useRef<'heading' | 'start' | null>(null);
  const latest = lastPracticeActivity(training, submissions, now);
  const gap = latest !== null && localDayDistance(latest, now) >= 7;
  const card = selection ? training.cards.find(item => reviewKey(item.problem) === selection.key
    && item.revision === selection.revision && item.dueAt === selection.dueAt && item.pausedAt == null && item.dueAt <= now) : undefined;
  const task = canUsePreview ? returnPracticeTask(plan, completed) : null;
  const finished = plan.tasks.length > 0 && plan.tasks.every(item => completed.includes(item.id));
  const topic = PRACTICE_TOPICS.find(item => item.id === plan.topicId);

  useEffect(() => {
    if (focus.current === 'heading') heading.current?.focus();
    if (focus.current === 'start') start.current?.focus();
    focus.current = null;
  });

  function choose(next: ReturnReviewOrder) {
    const review = returnReview(training.cards, now, plan.topicId, next);
    setOrder(next);
    setSelection(review ? { key: reviewKey(review.problem), revision: review.revision, dueAt: review.dueAt } : null);
    setError('');
  }

  function begin() {
    choose('oldest');
    setRated(false);
    focus.current = 'heading';
    setOpen(true);
  }

  function close() {
    focus.current = 'start';
    setOpen(false);
    setSelection(null);
    setError('');
  }

  function rate(grade: ReviewGrade) {
    if (!card || rated) return;
    if (!onGrade(reviewKey(card.problem), grade, card.revision, card.dueAt)) {
      setError('The review could not be confirmed in storage. Check the training storage status before continuing.');
      return;
    }
    setRated(true);
    focus.current = 'heading';
    heading.current?.focus();
  }

  // First-time learners already have the primary daily session above this panel.
  if (latest === null && !returnReview(training.cards, now, plan.topicId, 'oldest')) return null;

  return <section aria-labelledby="return-practice-title"
    className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <h2 ref={heading} id="return-practice-title" tabIndex={-1} className="font-display text-xl font-semibold text-[rgb(var(--foreground))]">
      {gap ? 'Return to practice' : 'Short practice session'}
    </h2>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">
      {gap ? 'It has been at least a week since your last recorded activity. Start with one small step if you like.'
        : 'Choose a small session whenever you want a lighter way into practice.'}
      {' '}Your existing plan and review dates stay in place until you explicitly rate a review.
    </p>
    {!open ? <Button ref={start} type="button" variant="outline" onClick={begin}>Start a short session</Button> : <div className="space-y-4">
      <p className="text-sm">Choose any step below. Spend a few minutes on one step or continue when you are ready.</p>
      {!rated && <div>
        <label htmlFor="return-review-order" className="text-sm font-medium">Review priority for this session</label>
        <select id="return-review-order" value={order} onChange={event => choose(event.target.value as ReturnReviewOrder)}
          className="mt-1 block min-h-11 w-full max-w-sm rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3">
          <option value="oldest">Oldest due first</option>
          <option value="topic">Current plan topic first</option>
        </select>
        <p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">This changes only the suggestion shown here.</p>
        <p role="status" className="sr-only">{card ? `Suggested review ${card.problem.contestId}${card.problem.index}` : 'No suggested review'}</p>
      </div>}
      <div className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
        <h3 className="font-semibold">1. Recall a review</h3>
        {rated ? <p role="status" className="text-sm">Review recorded. You can continue with another step or finish here.</p>
          : card ? <>
            <ProblemLink problem={card.problem} topicId={card.topicId} />
            <p className="text-sm">Try recalling the approach before rating your memory.</p>
            <ReviewRecall card={card} renderProblem={problem => <ProblemLink problem={problem} topicId={card.topicId} />} />
            <p className="text-xs text-[rgb(var(--muted-foreground))]">Rate how easily you recalled the approach. Again means you could not recall it.</p>
            <div role="group" aria-label="Rate this review" className="flex flex-wrap gap-2">
              {(['again', 'hard', 'good', 'easy'] as const).map(value => <Button key={value} type="button" variant="outline"
                onClick={() => rate(value)}>{value[0].toUpperCase() + value.slice(1)}</Button>)}
            </div>
          </> : selection ? <><p role="status" className="text-sm">This review is no longer available in this session.</p>
            <Button type="button" variant="outline" onClick={() => choose(order)}>Refresh suggestion</Button></>
            : <p className="text-sm text-[rgb(var(--muted-foreground))]">No active reviews are due. Continue with the lesson or practice.</p>}
        {error && <p role="alert" className="text-sm">{error}</p>}
      </div>
      <div className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
        <h3 className="font-semibold">2. Revisit the lesson</h3>
        <p className="text-sm">{topic?.title ?? 'Current topic'} · {plan.level}</p>
        <Button type="button" variant="outline" onClick={() => onLesson(plan.topicId, plan.level)}>Open lesson</Button>
      </div>
      <div className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
        <h3 className="font-semibold">3. Try one problem</h3>
        {task?.problem ? <ProblemLink problem={task.problem} topicId={task.topicId} /> : finished && continuation ? <>
          <p className="text-sm">Another suggestion · {continuation.level} · Target {continuation.target.toLocaleString()}</p>
          <ProblemLink problem={continuation.problem} topicId={continuation.topicId} level={continuation.level} returnTo="home" />
          {partialHistory && <p className="text-xs text-[rgb(var(--muted-foreground))]">Only loaded Codeforces history was checked. This problem may already be solved.</p>}
        </> : <p className="text-sm text-[rgb(var(--muted-foreground))]">
          {finished && continuationUnavailable ? 'Additional suggestions are unavailable until problem data and profile history are ready.'
            : finished ? 'No additional matching problem is available for this plan’s topic and level.'
              : canUsePreview ? 'No unfinished problem is available in this plan yet.' : 'Problem suggestions are still unavailable or loading.'}
        </p>}
      </div>
      <Button type="button" variant="outline" onClick={close}>Finish short session</Button>
    </div>}
  </section>;
}
