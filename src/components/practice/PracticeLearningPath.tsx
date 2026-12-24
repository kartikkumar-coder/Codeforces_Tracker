import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { BookOpen, CheckCircle2, ChevronRight, Lightbulb, Play, Route } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { TopicProblemBank } from '@/components/practice/TopicProblemBank';
import { TopicMasteryPanel } from '@/components/practice/TopicMasteryPanel';
import { MASTERY_LEVELS, masteryBand, masteryTarget, studyKey, type MasteryLevel } from '@/lib/practiceMastery';
import { PRACTICE_CHECKS, PRACTICE_TOPICS } from '@/lib/practiceCurriculum';
import { PRACTICE_GUIDES } from '@/lib/practiceGuides';
import {
  chooseNextTopic, getLearningProblems, getTopicMastery, getTopicProgress, learningStorageKey, mergeLearningPreferences,
  readLearningPreferences, topicTarget, writeLearningPreferences,
  type LearningPreferences, type TopicProgress,
} from '@/lib/practiceLearning';
import { requestSolveNavigation, solvePath } from '@/lib/navigation';
import type { CFProblem, CFSubmission } from '@/types';

interface PracticeLearningPathProps {
  accountId: string | null;
  handle: string;
  hasProfile: boolean;
  target: number;
  customTarget: boolean;
  onUseTarget: () => void;
  problems: readonly CFProblem[];
  problemsLoading: boolean;
  problemsFailed: boolean;
  submissions: readonly CFSubmission[] | null;
  submissionsLoading: boolean;
  onRetryHistory?: () => void;
  queued: readonly Pick<CFProblem, 'contestId' | 'index'>[];
  onSave: (problem: CFProblem) => void;
  saving: boolean;
}

const stages = [...new Set(PRACTICE_TOPICS.map(topic => topic.stage))];

function openProblem(event: MouseEvent<HTMLAnchorElement>, contestId: number, index: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  requestSolveNavigation(contestId, index);
}

export function PracticeLearningPath(props: PracticeLearningPathProps) {
  const key = learningStorageKey(props.accountId, props.handle);
  return <LearningPath key={key} storageKey={key} {...props} />;
}

function LearningPath({
  storageKey, target, customTarget, onUseTarget, problems, problemsLoading, problemsFailed, submissions,
  submissionsLoading, onRetryHistory, queued, onSave, saving, accountId, hasProfile,
}: PracticeLearningPathProps & { storageKey: string }) {
  const [preferences, setPreferences] = useState<LearningPreferences>(() => readLearningPreferences(storageKey));
  const [guestImported, setGuestImported] = useState(false);
  const [levelChoice, setLevelChoice] = useState<{ topicId: string; level: MasteryLevel } | null>(null);
  const guestPreferences = useMemo(() => hasProfile ? readLearningPreferences(learningStorageKey(null, '')) : null, [hasProfile]);
  const hasGuestProgress = guestPreferences && (guestPreferences.selectedTopic !== null
    || guestPreferences.read.length > 0 || guestPreferences.skipped.length > 0 || guestPreferences.practiced.length > 0
    || (guestPreferences.studied?.length ?? 0) > 0);
  const practiceHeading = useRef<HTMLHeadingElement>(null);
  const masteries = useMemo(() => new Map(PRACTICE_TOPICS.map(topic => [topic.id,
    getTopicMastery(topic, submissions ?? [], preferences.practiced)])), [submissions, preferences.practiced]);
  const progress = useMemo(() => getTopicProgress(submissions ?? [], target, preferences.practiced, customTarget)
    .map(item => ({ ...item, complete: masteries.get(item.topic.id)?.completedLevels === 4 })),
  [submissions, target, preferences.practiced, customTarget, masteries]);
  const recommended = useMemo(() => chooseNextTopic(progress, preferences.skipped), [progress, preferences.skipped]);
  const selected = progress.find(item => item.topic.id === preferences.selectedTopic) ?? recommended ?? progress[0];
  const topic = selected.topic;
  const mastery = masteries.get(topic.id)!;
  const level = levelChoice?.topicId === topic.id ? levelChoice.level : mastery.nextLevel;
  const effectiveTarget = topicTarget(topic, target, customTarget);
  const levelTarget = masteryTarget(topic, level, effectiveTarget);
  const levelProblems = useMemo(() => problems.filter(problem => problem.rating !== undefined
    && masteryBand(topic, problem.rating) === level), [problems, topic, level]);
  const suggestions = useMemo(
    () => getLearningProblems(topic, levelTarget, levelProblems, submissions ?? [], queued, preferences.practiced, true, true),
    [topic, levelTarget, levelProblems, submissions, queued, preferences.practiced]
  );
  const completed = progress.filter(item => item.complete).length;
  const skipped = preferences.skipped.includes(topic.id);
  const read = preferences.read.includes(topic.id);
  const check = PRACTICE_CHECKS[topic.id];
  const guide = PRACTICE_GUIDES[topic.id];

  useEffect(() => { writeLearningPreferences(storageKey, preferences); }, [storageKey, preferences]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey) setPreferences(readLearningPreferences(storageKey));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey]);

  const selectTopic = (id: string | null) => {
    setLevelChoice(null);
    setPreferences(current => ({ ...current, selectedTopic: id }));
  };
  const studyMark = studyKey(topic.id, level);
  const toggleStudied = () => setPreferences(current => {
    const studied = current.studied ?? [];
    return { ...current, studied: studied.includes(studyMark) ? studied.filter(key => key !== studyMark) : [...studied, studyMark] };
  });
  const toggleRead = () => setPreferences(current => ({
    ...current,
    read: current.read.includes(topic.id) ? current.read.filter(id => id !== topic.id) : [...current.read, topic.id],
  }));
  const toggleSkipped = () => setPreferences(current => ({
    ...current,
    selectedTopic: null,
    skipped: current.skipped.includes(topic.id) ? current.skipped.filter(id => id !== topic.id) : [...current.skipped, topic.id],
  }));
  const recordPractice = (problem: CFProblem & { contestId: number; rating: number }) => setPreferences(current => ({
    ...current,
    selectedTopic: topic.id,
    practiced: [...current.practiced.filter(record => !(record.topicId === topic.id
      && record.contestId === problem.contestId && record.index === problem.index)),
    { topicId: topic.id, contestId: problem.contestId, index: problem.index, name: problem.name, rating: problem.rating }],
  }));
  const undoPractice = (contestId: number, index: string) => setPreferences(current => ({
    ...current,
    practiced: current.practiced.filter(record => !(record.topicId === topic.id && record.contestId === contestId && record.index === index)),
  }));
  const goToPractice = () => {
    practiceHeading.current?.focus();
    practiceHeading.current?.scrollIntoView?.({ block: 'start' });
  };

  return (
    <section className="space-y-5" aria-labelledby="learning-path-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-[rgb(var(--primary))]">
            <Route aria-hidden="true" className="size-4" /> Guided learning path
          </div>
          <h2 id="learning-path-title" className="mt-2 font-display text-2xl font-semibold text-[rgb(var(--foreground))]">Your next lesson</h2>
          <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
            Study a technique, check your understanding, then solve problems in order.
          </p>
        </div>
        <div className="min-w-40 text-sm text-[rgb(var(--muted-foreground))]">
          {completed} of {progress.length} topics mastered
          <div role="progressbar" aria-label="Topics mastered" aria-valuemin={0}
            aria-valuemax={progress.length} aria-valuenow={completed}
            className="mt-2 h-2 overflow-hidden rounded-full bg-[rgb(var(--muted))]">
            <div className="h-full rounded-full bg-[rgb(var(--success))]" style={{ width: `${completed / progress.length * 100}%` }} />
          </div>
        </div>
      </div>
      {hasGuestProgress && !guestImported && guestPreferences && <div className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
        <p className="text-[rgb(var(--muted-foreground))]">This browser has guest learning progress.</p>
        <button type="button" className="mt-2 font-medium text-[rgb(var(--primary))] underline" onClick={() => {
          setPreferences(current => mergeLearningPreferences(current, guestPreferences));
          setGuestImported(true);
        }}>Import guest progress</button>
      </div>}
      {guestImported && <p role="status" className="text-sm text-[rgb(var(--success))]">Guest progress imported into this browser’s profile.</p>}

      <div className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-[rgb(var(--muted-foreground))]">{topic.stage}</p>
            <h3 className="mt-1 font-display text-2xl font-semibold text-[rgb(var(--foreground))]">{topic.title}</h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[rgb(var(--foreground))]">{topic.goal}</p>
          </div>
          <div className="min-w-48">
            <label htmlFor="learning-topic" className="text-sm font-semibold text-[rgb(var(--foreground))]">Choose a topic</label>
            <select id="learning-topic" value={topic.id} onChange={event => selectTopic(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
              {stages.map(stage => <optgroup key={stage} label={stage}>
                {progress.filter(item => item.topic.stage === stage).map(item =>
                  <option key={item.topic.id} value={item.topic.id}>{item.topic.title}{item.complete ? ' · mastered' : ''}</option>)}
              </optgroup>)}
            </select>
          </div>
        </div>
        <p className="mt-4 text-sm text-[rgb(var(--muted-foreground))]">
          {!hasProfile ? 'Connect a profile to use Codeforces history for recommendations. Browser practice records count now.'
            : submissionsLoading ? 'Loading Codeforces history. Suggestions may change when it arrives.'
            : submissions === null ? 'Codeforces history is unavailable. Browser practice records still count.'
            : !recommended ? 'Every topic is mastered or skipped. Revisit a topic or add a skipped topic back.'
            : recommended?.topic.id === topic.id ? 'Recommended next based on prerequisites and your loaded submissions.'
              : selected.complete ? 'You have mastered this topic. Revisit any level to maintain your skills.'
                : 'You can study any topic at your own pace.'}
        </p>
        {hasProfile && submissions === null && !submissionsLoading && onRetryHistory &&
          <button type="button" className="mt-2 text-sm text-[rgb(var(--primary))] underline" onClick={onRetryHistory}>Retry loading history</button>}
        {preferences.selectedTopic && recommended && <button type="button" onClick={() => selectTopic(null)}
          className="mt-2 text-sm text-[rgb(var(--primary))] underline">Return to recommended topic</button>}

        <div className="mt-6">
          <TopicMasteryPanel topic={topic} mastery={mastery} level={level}
            studiedLevels={MASTERY_LEVELS.filter(item => preferences.studied?.includes(studyKey(topic.id, item.id))).map(item => item.id)}
            onLevel={next => setLevelChoice({ topicId: topic.id, level: next })} onStudied={toggleStudied} onPractice={goToPractice} />
        </div>
        <details className="mt-6 border-t border-[rgb(var(--card-border))] pt-5">
          <summary className="cursor-pointer text-lg font-semibold text-[rgb(var(--foreground))]">
            <BookOpen aria-hidden="true" className="mr-2 inline size-5 text-[rgb(var(--primary))]" /> Topic quick reference
          </summary>
          <p className="mt-2 text-sm leading-6 text-[rgb(var(--muted-foreground))]"><strong className="text-[rgb(var(--foreground))]">When to use it.</strong> {topic.recognition}</p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-[rgb(var(--foreground))]">
            {topic.steps.map(step => <li key={step}>{step}</li>)}
          </ol>
          <div className="mt-4 rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--muted))]/40 p-4">
            <p className="text-sm font-semibold text-[rgb(var(--foreground))]">Worked example</p>
            <p className="mt-1 text-sm leading-6 text-[rgb(var(--muted-foreground))]">{topic.example}</p>
          </div>
          <p className="mt-3 text-sm leading-6 text-[rgb(var(--muted-foreground))]"><strong className="text-[rgb(var(--foreground))]">Common mistake.</strong> {topic.pitfall}</p>
          <div key={topic.id} className="mt-4 space-y-2">
            {guide && <details className="rounded-lg border border-[rgb(var(--card-border))] p-3 text-sm">
              <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Algorithm outline and complexity</summary>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-[rgb(var(--background))] p-3 text-xs text-[rgb(var(--foreground))]">{guide.outline}</pre>
              <p className="mt-2 text-[rgb(var(--muted-foreground))]">{guide.cost}</p>
            </details>}
            {check && <details className="rounded-lg border border-[rgb(var(--card-border))] p-3 text-sm">
              <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Check your understanding</summary>
              <p className="mt-3 text-[rgb(var(--foreground))]">{check.question}</p>
              <details className="mt-2"><summary className="cursor-pointer text-[rgb(var(--primary))]">Show answer</summary>
                <p className="mt-1 text-[rgb(var(--muted-foreground))]">{check.answer}</p>
              </details>
            </details>}
          </div>
        </details>
        <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" onClick={() => { if (!read) toggleRead(); goToPractice(); }}>
              <Play aria-hidden="true" className="size-4" /> {read ? 'Go to practice' : 'Mark read and practice'}
            </Button>
            <button type="button" onClick={toggleSkipped} className="rounded-lg px-3 py-2 text-sm text-[rgb(var(--muted-foreground))] underline">
              {skipped ? 'Add back to path' : 'Skip for now'}
            </button>
            {(selected.complete || skipped) && recommended && <button type="button" onClick={() => selectTopic(null)}
              className="rounded-lg px-3 py-2 text-sm text-[rgb(var(--primary))] underline">Next recommended topic</button>}
        </div>
        <p className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">Lesson reading and topic choices are saved in this browser.</p>
      </div>

      <section aria-labelledby="practice-topic-problems" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 ref={practiceHeading} tabIndex={-1} id="practice-topic-problems" className="text-xl font-semibold text-[rgb(var(--foreground))]">Practice this topic</h3>
            <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
              {MASTERY_LEVELS.find(item => item.id === level)?.label} practice · {mastery.bands[level]} distinct problems completed in this level.
              {' '}Suggested target {levelTarget.toLocaleString()}.
              {effectiveTarget > target && ' This topic starts above your selected target.'}
              {effectiveTarget < target && ' The default level is capped for this topic.'}
            </p>
            {effectiveTarget < target && <button type="button" onClick={onUseTarget}
              className="mt-2 text-sm text-[rgb(var(--primary))] underline">Use rating {target.toLocaleString()} within this level</button>}
          </div>
        </div>
        {problemsLoading && <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">Loading practice problems…</p>}
        {!problemsLoading && !problemsFailed && suggestions.length === 0 && <p className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm text-[rgb(var(--muted-foreground))]">
          No unsolved recommendations match this level near the target. Browse the bank below or choose another level.
        </p>}
        {!problemsLoading && !problemsFailed && suggestions.map(({ problem, step, prior }) => (
          <article key={problem.contestId + '/' + problem.index} className="rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[rgb(var(--primary))]">{step}{prior === 'saved' ? ' · Saved' : prior === 'attempted' ? ' · Retry an attempt' : ''}</p>
                <a href={solvePath(problem.contestId, problem.index)} target="_blank" rel="noreferrer"
                  onClick={event => openProblem(event, problem.contestId, problem.index)}
                  className="mt-1 inline-flex items-center gap-1 font-semibold text-[rgb(var(--foreground))] underline underline-offset-4">
                  {problem.index}. {problem.name} <ChevronRight aria-hidden="true" className="size-4" />
                </a>
                <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{problem.contestId}{problem.index} · Rating {problem.rating.toLocaleString()}</p>
              </div>
              {accountId && <Button type="button" variant="outline" size="sm" disabled={prior === 'saved' || saving}
                onClick={() => onSave(problem)}>{prior === 'saved' ? 'In your queue' : 'Save to practice'}</Button>}
            </div>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-[rgb(var(--primary))]"><Lightbulb aria-hidden="true" className="mr-1 inline size-4" /> Topic hints</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-[rgb(var(--muted-foreground))]">
                {topic.hints.map(hint => <li key={hint}>{hint}</li>)}
              </ol>
            </details>
            <button type="button" onClick={() => recordPractice(problem)}
              className="mt-3 text-sm text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
              Mark practiced in this browser
            </button>
          </article>
        ))}
        {!problemsLoading && !problemsFailed && <TopicProblemBank
          key={topic.id + ':' + level + ':' + levelTarget}
          topic={topic}
          level={level}
          target={levelTarget}
          problems={problems}
          submissions={submissions}
          queued={queued}
          records={preferences.practiced}
          canSave={accountId !== null}
          saving={saving}
          onSave={onSave}
          onRecord={recordPractice}
        />}
        {preferences.practiced.some(record => record.topicId === topic.id) && <details className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
          <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Your browser practice records</summary>
          <p className="mt-2 text-[rgb(var(--muted-foreground))]">These are self reported. Codeforces acceptance is tracked separately.</p>
          <ul className="mt-2 space-y-2">
            {preferences.practiced.filter(record => record.topicId === topic.id).map(record =>
              <li key={record.contestId + '/' + record.index} className="flex flex-wrap items-center gap-3">
                <a href={solvePath(record.contestId, record.index)} target="_blank" rel="noreferrer"
                  onClick={event => openProblem(event, record.contestId, record.index)}
                  className="text-[rgb(var(--foreground))] underline">{record.contestId}{record.index}. {record.name}</a>
                <button type="button" onClick={() => undoPractice(record.contestId, record.index)}
                  className="text-[rgb(var(--primary))] underline">Undo record</button>
              </li>)}
          </ul>
        </details>}
      </section>

      <details className="rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:p-5">
        <summary className="cursor-pointer font-semibold text-[rgb(var(--foreground))]">Browse the full learning path</summary>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {stages.map(stage => <div key={stage}>
            <h3 className="font-semibold text-[rgb(var(--foreground))]">{stage}</h3>
            <ul className="mt-2 space-y-1">
              {progress.filter(item => item.topic.stage === stage).map((item: TopicProgress) => <li key={item.topic.id}>
                <button type="button" onClick={() => selectTopic(item.topic.id)} aria-current={topic.id === item.topic.id ? 'step' : undefined}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-[rgb(var(--foreground))] hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
                  {item.complete && <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-[rgb(var(--success))]" />}
                  <span className="flex-1">{item.topic.title}</span>
                  <span className="text-xs text-[rgb(var(--muted-foreground))]">{preferences.skipped.includes(item.topic.id) ? 'Skipped' : `${masteries.get(item.topic.id)?.rank} · ${masteries.get(item.topic.id)?.total} completed`}</span>
                </button>
              </li>)}
            </ul>
          </div>)}
        </div>
      </details>
    </section>
  );
}
