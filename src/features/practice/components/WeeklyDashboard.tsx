import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cfApi } from '@/shared/api/api';
import { solvePath } from '@/app/navigation';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { contestStorageKey } from '@/features/practice/model/contestTraining';
import { useContestStore } from '@/features/practice/model/useContestStore';
import { weeklyDashboard } from '@/features/practice/model/weeklyDashboard';
import { weeklyReflection } from '@/features/practice/model/weeklyReflection';
import type { ReviewProblem } from '@/features/practice/model/reviewScheduler';
import { focusPracticeSection, revealSection } from '@/features/practice/components/revealPracticeSection';
import type { GoalSettings } from '@/features/practice/model/learningGoal';
import type { HistoryQuality } from '@/features/practice/model/progressInsights';
import type { TrainingState } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

interface Props {
  accountId: string | null;
  handle: string;
  training: TrainingState;
  goal: GoalSettings | null;
  submissions: readonly CFSubmission[] | null;
  historyQuality: HistoryQuality;
  storageError?: string | null;
  onOpenReflectionTopic?: (topicId: string) => void;
  onBeginReflection?: (topicId?: string, problem?: ReviewProblem) => void;
}

const date = (time: number) => new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dateTime = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const link = 'font-medium text-[rgb(var(--primary))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';

/** Profile changes remount the local contest reader before showing any data. */
export function WeeklyDashboard(props: Props) {
  return <Dashboard key={contestStorageKey(props.accountId, props.handle)} {...props} />;
}

function Dashboard({ accountId, handle, training, goal, submissions, historyQuality, storageError,
  onOpenReflectionTopic, onBeginReflection }: Props) {
  const { store, error } = useContestStore(contestStorageKey(accountId, handle));
  const [now, setNow] = useState(Date.now);
  const heading = useRef<HTMLHeadingElement>(null);
  const contestSection = useRef<HTMLDivElement>(null);
  const contestHeading = useRef<HTMLHeadingElement>(null);
  const loadScheduleButton = useRef<HTMLButtonElement>(null);
  const [scheduleRequested, setScheduleRequested] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (scheduleRequested || !contestSection.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        if (document.activeElement === loadScheduleButton.current) contestHeading.current?.focus({ preventScroll: true });
        setScheduleRequested(true);
        observer.disconnect();
      }
    }, { rootMargin: '200px' });
    observer.observe(contestSection.current);
    return () => observer.disconnect();
  }, [scheduleRequested]);
  const contests = useQuery({ queryKey: ['contest-preparation-contests'], queryFn: () => cfApi.getContestCatalog(),
    enabled: scheduleRequested,
    staleTime: query => query.state.data?.stale ? 0 : 5 * 60 * 1000 });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    const onVisible = () => { if (!document.hidden) setNow(Date.now()); };
    const focus = () => {
      if (window.location.hash === '#weekly-dashboard') heading.current?.focus();
      else if (window.location.hash === '#opportunity-planner-title') focusPracticeSection('opportunity-planner-title');
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('hashchange', focus);
    focus();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('hashchange', focus);
    };
  }, []);
  const view = weeklyDashboard({ now, training, sessions: store.sessions, submissions: submissions ?? [], contests: contests.data?.contests ?? [] });
  const goalLabel = goal?.kind === 'rating' ? `${goal.rating} rating` : goal?.kind === 'topic'
    ? PRACTICE_TOPICS.find(t => t.id === goal.topicId)?.title ?? 'Topic goal' : null;
  const partial = historyQuality !== 'complete';
  const reflection = weeklyReflection(view.week.start, now, training.journal,
    historyQuality === 'complete' || historyQuality === 'partial' ? view.judged : [],
    goal?.kind === 'topic' ? goal.topicId : null);
  const reflectionTopic = PRACTICE_TOPICS.find(topic => topic.id === reflection?.topicId);
  return <section id="weekly-dashboard" aria-labelledby="weekly-dashboard-title"
    className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <header>
      <h2 id="weekly-dashboard-title" ref={heading} tabIndex={-1} className="font-display text-2xl font-semibold">Weekly dashboard</h2>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">{date(view.week.start)} – {date(view.week.days[6])} · Local calendar week</p>
    </header>
    {(storageError || error) && <p role="alert">{storageError || error}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2">
        <h3 className="font-semibold">Learning goal</h3>
        {goal ? <p>{goalLabel} · {goal.weeklyMinutes} minutes per week</p> : <p>No weekly goal set.</p>}
        <p>{Math.floor(view.timedMs / 60_000)} recorded contest-timer minutes this week. Other study time is not tracked here.</p>
        <a className={link} href="#goal-path-title" onClick={event => revealSection(event, 'goal-path-title')}>Manage learning goal</a>
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">Judged activity</h3>
        {submissions === null ? <p>{historyQuality === 'loading' ? 'Loading submission history…' : 'Submission history unavailable.'}</p> : <>
          <p>{view.judged.length} judged submissions · {view.accepted} distinct accepted problems</p>
          {partial && <p className="text-sm">History is {historyQuality}. These counts may be incomplete or out of date.</p>}
          <ul className="grid grid-cols-7 gap-1 text-center text-xs" aria-label="Judged submissions by day">
            {view.days.map(day => <li key={day.start} className="rounded-md border border-[rgb(var(--card-border))] p-1">
              <span className="block">{new Date(day.start).toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span>{day.submissions}</span>
            </li>)}
          </ul>
          {view.judged.length > 0 && <ul className="space-y-1 text-sm" aria-label="Recent judged submissions">
            {view.judged.slice(0, 5).map(s => <li key={s.id}>
              <a className={link} href={solvePath(s.contestId ?? s.problem.contestId!, s.problem.index)}>{s.problem.name}</a> · {s.verdict}
            </li>)}
          </ul>}
        </>}
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">Reviews due this week</h3>
        <p>{view.reviews.length} scheduled or overdue</p>
        <ul className="space-y-1 text-sm">{view.reviews.slice(0, 5).map(card => <li key={`${card.problem.contestId}/${card.problem.index}`}>
          <a className={link} href={solvePath(card.problem.contestId, card.problem.index)}>{card.problem.name}</a> · {dateTime(card.dueAt)}
        </li>)}</ul>
        <a className={link} href="#review-queue-title" onClick={event => revealSection(event, 'review-queue-title')}>Open spaced review</a>
      </div>
      <div ref={contestSection} className="space-y-2">
        <h3 ref={contestHeading} tabIndex={-1} className="font-semibold">Contest plans</h3>
        {error ? <p>Saved contest plans could not be read.</p> : view.plans.length ? <ul>
          {view.plans.map(s => <li key={s.id}>{s.name} · {s.status}</li>)}
        </ul> : <p>No active local contest session.</p>}
        {contests.data?.stale && <p role="status">The contest schedule may be out of date.{' '}
          <button type="button" className={link} onClick={() => void contests.refetch()}>Retry schedule</button></p>}
        {!scheduleRequested && !contests.data ? <button ref={loadScheduleButton} type="button" className={link} onClick={() => {
          contestHeading.current?.focus({ preventScroll: true }); setScheduleRequested(true);
        }}>Load upcoming contests</button> :
          contests.isPending ? <p>Loading upcoming contests…</p> : contests.isError ? <p role="status">Upcoming contests unavailable.{' '}
          <button type="button" className={link} onClick={() => void contests.refetch()}>Retry</button></p> :
          view.upcoming.length ? <ul className="space-y-1 text-sm" aria-label="Upcoming contests this week">
            {view.upcoming.slice(0, 5).map(c => <li key={c.id}>{c.name} · {dateTime(c.startTimeSeconds * 1000)}</li>)}
          </ul> : <p>{contests.data?.stale ? 'No upcoming contests in the cached schedule.' : 'No listed upcoming contests this week.'}</p>}
        <a className={link} href="#contest-preparation-title" onClick={event => revealSection(event, 'contest-preparation-title')}>Open contest preparation</a>
        <a className={link + ' block'} href="#opportunity-planner-title" onClick={event => revealSection(event, 'opportunity-planner-title')}>Plan a competition opportunity</a>
      </div>
    </div>
    <section aria-labelledby="weekly-reflection-title" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
      <h3 id="weekly-reflection-title" className="font-semibold">Weekly reflection</h3>
      {reflection && reflectionTopic ? <>
        <p>{reflection.source === 'journal'
          ? `An open ${reflection.category?.toLowerCase()} journal entry points to ${reflectionTopic.title}.`
          : `A judged attempt in your loaded activity suggests revisiting ${reflectionTopic.title}.`}</p>
        {reflection.problem && <p className="text-sm">Problem {reflection.problem.contestId}{reflection.problem.index} · {reflection.problem.name}</p>}
        {reflection.source === 'judged' && <p className="text-sm">No acceptance for this problem appears in the loaded activity this week. A verdict alone does not identify the cause.</p>}
        {onOpenReflectionTopic && <button type="button" className={link}
          onClick={() => onOpenReflectionTopic(reflection.topicId)}>Review {reflectionTopic.title}</button>}
      </> : <p>No recent difficulty is available to suggest a topic. Rest days are fine.</p>}
      <p className="text-sm">What felt difficult, and what would you try next? Reflect only if useful.</p>
      {onBeginReflection && <button type="button" className={link}
        onClick={() => onBeginReflection(reflection?.topicId, reflection?.problem)}>Write in the mistake journal</button>}
    </section>
    {accountId && <p><a className={link} href="/settings">Configure optional weekly practice reminders in notification settings</a></p>}
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Goals, reviews and contest sessions shown here use the current profile’s saved training data.</p>
  </section>;
}
