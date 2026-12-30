import { lazy, Suspense, useRef } from 'react';
import { AsyncErrorBoundary } from '@/shared/components/errors/AsyncErrorBoundary';
import { MASTERY_LEVELS, masteryRange, milestoneRankLabel, type MasteryLevel, type TopicMastery } from '@/features/practice/model/mastery';
import type { PracticeTopic } from '@/features/practice/model/curriculum';

const TopicStudyReader = lazy(() => import('@/features/practice/components/TopicStudyReader'));
const TopicRecallCheckpoint = lazy(() => import('@/features/practice/components/TopicRecallCheckpoint'));

interface TopicMasteryPanelProps {
  topic: PracticeTopic;
  learningKey: string;
  allowLegacyLabRecovery?: boolean;
  mastery: TopicMastery;
  latestAccepted?: number | null;
  selfReportDates?: { latest: number | null; undated: boolean };
  historyQuality?: 'loading' | 'stale' | 'unavailable' | 'partial' | 'complete';
  level: MasteryLevel;
  studiedLevels: readonly MasteryLevel[];
  onLevel: (level: MasteryLevel) => void;
  onStudied: () => void;
  onPractice: () => void;
}

export function TopicMasteryPanel({ topic, learningKey, allowLegacyLabRecovery = false, mastery, latestAccepted, selfReportDates, historyQuality, level, studiedLevels, onLevel, onStudied, onPractice }: TopicMasteryPanelProps) {
  const studied = studiedLevels.includes(level);
  const guide = useRef<HTMLDivElement>(null);
  const checkpoint = useRef<HTMLDivElement>(null);
  return (
    <section aria-labelledby="topic-mastery-title" className="space-y-4 rounded-xl border border-[rgb(var(--card-border))] p-4 sm:p-5">
      <div>
        <h4 id="topic-mastery-title" className="text-lg font-semibold text-[rgb(var(--foreground))]">Practice milestones · {milestoneRankLabel(mastery.rank)}</h4>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
          {mastery.total} distinct problems recorded · {mastery.accepted} accepted on Codeforces · {mastery.selfReported} self reported only
        </p>
        <p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">
          {latestAccepted ? 'Latest loaded acceptance · ' + new Date(latestAccepted * 1000).toLocaleDateString() : 'No dated acceptance in the loaded evidence.'}
          {historyQuality && historyQuality !== 'complete' ? ' History is ' + historyQuality + '; missing records do not establish ability.' : ''}
        </p>
        {selfReportDates && (selfReportDates.latest !== null || selfReportDates.undated) && <p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">
          {selfReportDates.latest !== null && <>Latest self-reported mark · <time dateTime={new Date(selfReportDates.latest).toISOString()}>{new Date(selfReportDates.latest).toLocaleDateString()}</time>. </>}
          {selfReportDates.undated && 'Some older self-reports have no date.'}
        </p>}
        <p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">Milestones describe recorded practice coverage. Self-reports and accepted solutions do not establish independent mastery.</p>
        <div role="progressbar" aria-label="Practice milestones completed" aria-valuemin={0} aria-valuemax={4}
          aria-valuenow={mastery.completedLevels} className="mt-2 h-2 overflow-hidden rounded-full bg-[rgb(var(--muted))]">
          <div className="h-full rounded-full bg-[rgb(var(--success))]" style={{ width: mastery.completedLevels * 25 + '%' }} />
        </div>
        <p className="mt-2 text-sm text-[rgb(var(--muted-foreground))]">
          {mastery.completedLevels === 4 ? 'All practice milestones recorded. Try a fresh problem to check your understanding.'
            : 'Next milestone: ' + milestoneRankLabel(MASTERY_LEVELS[mastery.completedLevels].rank) + ' · ' + mastery.nextTotal + ' distinct problems total'
              + (mastery.nextBandRemaining > 0 ? ', including ' + mastery.nextBandRemaining + ' more at or above '
                + MASTERY_LEVELS[mastery.completedLevels].label + ' difficulty.' : '.')}
        </p>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{studiedLevels.length} of 4 study units completed</p>
        <details className="mt-2 text-sm text-[rgb(var(--muted-foreground))]">
          <summary className="cursor-pointer text-[rgb(var(--primary))]">How milestones are calculated</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {MASTERY_LEVELS.map(item => <li key={item.id}>
              {milestoneRankLabel(item.rank)}: {item.total} distinct problems total{item.inBand > 0
                ? `, including ${item.inBand} at ${item.label} difficulty or higher` : ''}.
            </li>)}
          </ul>
          <p className="mt-2">Older self-reported records may have no date. Study, recall checks and local lab results are separate from judged verdicts. Each problem counts once per topic and may support multiple topics.</p>
        </details>
      </div>
      <div role="group" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="Study and problem levels">
        {MASTERY_LEVELS.map((item, index) => (
          <button key={item.id} type="button" aria-pressed={level === item.id} onClick={() => onLevel(item.id)}
            className={`rounded-lg border p-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] ${level === item.id
              ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/10'
              : 'border-[rgb(var(--card-border))] hover:bg-[rgb(var(--muted))]'}`}>
            <span className="block font-semibold text-[rgb(var(--foreground))]">{item.label}</span>
            <span className="mt-1 block text-[rgb(var(--muted-foreground))]">Rating {masteryRange(topic, item.id)}</span>
            <span className="mt-1 block text-[rgb(var(--muted-foreground))]">
              {mastery.bands[item.id]} completed{index < mastery.completedLevels ? ' · Milestone earned' : ''}
              {studiedLevels.includes(item.id) ? ' · Studied' : ''}
            </span>
          </button>
        ))}
      </div>
      <button type="button" onClick={onPractice}
        className="min-h-11 rounded-lg px-2 text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
        Jump to practice problems
      </button>
      <button type="button" onClick={() => { checkpoint.current?.focus(); checkpoint.current?.scrollIntoView?.({ block: 'start' }); }}
        className="min-h-11 rounded-lg px-2 text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
        Jump to recall checkpoint
      </button>
      <div ref={guide} role="region" tabIndex={-1} aria-label="Study guide" className="rounded-lg bg-[rgb(var(--muted))]/40 p-4 sm:p-5 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
        <AsyncErrorBoundary fallback={<div role="alert" className="text-sm">
          <p>The study guide could not be loaded.</p>
          <button type="button" className="mt-2 text-[rgb(var(--primary))] underline" onClick={() => window.location.reload()}>
            Reload study guide
          </button>
        </div>}>
          <Suspense fallback={<p role="status">Loading study guide…</p>}>
            <TopicStudyReader key={learningKey + ':' + topic.id + ':' + level} learningKey={learningKey} allowLegacyLabRecovery={allowLegacyLabRecovery}
              topicId={topic.id} level={level} studied={studied} onStudied={onStudied} onPractice={onPractice} />
          </Suspense>
        </AsyncErrorBoundary>
      </div>
      <div ref={checkpoint} role="region" aria-label="Recall checkpoint" tabIndex={-1}>
        <AsyncErrorBoundary fallback={<p role="alert" className="text-sm">The recall checkpoint could not be loaded. Reload the page to try again.</p>}>
          <Suspense fallback={<p role="status">Loading recall checkpoint…</p>}>
            <TopicRecallCheckpoint key={learningKey + ':' + topic.id} topicId={topic.id} learningKey={learningKey}
              onReview={() => { guide.current?.focus(); guide.current?.scrollIntoView?.({ block: 'start' }); }} onPractice={onPractice} />
          </Suspense>
        </AsyncErrorBoundary>
      </div>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">
        Study marks are saved in this browser. Milestones use distinct accepted or self-reported problems, independent of the target slider.
      </p>
    </section>
  );
}
