import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { cfApi } from '@/lib/api';
import type { CFProblem } from '@/types';
import { openAuthDialog } from '@/components/account/authDialogEvents';
import { Button } from '@/components/ui/Button';
import { LatestContestReview, type PracticeProblem } from './LatestContestReview';

interface QueueItem extends PracticeProblem {
  solved: boolean;
  savedAt?: number;
  solvedAt?: number;
}

type ContestProps = Pick<ComponentProps<typeof LatestContestReview>, 'ratingHistory' | 'contests' | 'submissions'>;

interface ContestPracticeProps extends ContestProps {
  accountId: string | null;
  handle: string;
  historyIncomplete?: boolean;
  onRefresh?: () => void;
  currentStreak?: number;
}

const STORAGE_ERROR = 'This browser could not update your practice queue. Check your browser storage and try again.';

function problemKey(contestId: number, index: string): string {
  return contestId + '/' + index;
}

function isQueueItem(value: unknown): value is QueueItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<QueueItem>;
  return typeof item.contestId === 'number' && Number.isSafeInteger(item.contestId) && item.contestId > 0
    && typeof item.index === 'string' && item.index.length > 0
    && typeof item.name === 'string' && typeof item.solved === 'boolean';
}

function readQueue(storageKey: string): QueueItem[] {
  const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(value) || !value.every(isQueueItem)) throw new Error('Invalid practice queue');
  return value;
}

function PracticeWorkspace({ storageKey, historyIncomplete, onRefresh, currentStreak, ...contest }: ContestProps & { storageKey: string; historyIncomplete?: boolean; onRefresh?: () => void; currentStreak?: number }) {
  const [queue, setQueue] = useState(() => {
    try {
      return { items: readQueue(storageKey), error: null as string | null };
    } catch {
      return { items: [], error: STORAGE_ERROR };
    }
  });

  const accepted = useMemo(() => {
    const keys = new Set<string>();
    for (const submission of contest.submissions ?? []) {
      const contestId = submission.contestId ?? submission.problem.contestId;
      if (contestId && submission.verdict === 'OK') keys.add(problemKey(contestId, submission.problem.index));
    }
    return keys;
  }, [contest.submissions]);
  const [recommendations, setRecommendations] = useState<CFProblem[]>([]);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [recommendationError, setRecommendationError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setRecommendationsLoading(true);
    setRecommendationError(false);
    void cfApi.getProblems().then(({ problems }) => {
      if (!active) return;
      const solved = new Set(accepted);
      const queued = new Set(queue.items.map(item => problemKey(item.contestId, item.index)));
      const rating = contest.ratingHistory?.at(-1)?.newRating;
      const target = rating ?? 800;
      const candidates = problems.filter(problem => problem.contestId && problem.rating
        && problem.rating >= Math.max(800, target - 200) && problem.rating <= target + 200
        && !solved.has(problemKey(problem.contestId, problem.index))
        && !queued.has(problemKey(problem.contestId, problem.index)));
      const tagCounts = new Map<string, number>();
      for (const submission of contest.submissions ?? []) {
        if (submission.verdict !== 'OK') continue;
        for (const tag of submission.problem.tags ?? []) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
      const topicScore = (problem: CFProblem) => Math.max(0, ...problem.tags.map(tag => tagCounts.get(tag) ?? 0));
      candidates.sort((a, b) => Math.abs((a.rating ?? target) - target) - Math.abs((b.rating ?? target) - target)
        || topicScore(b) - topicScore(a));
      setRecommendations(candidates.slice(0, 3));
    }).catch(() => {
      if (active) { setRecommendations([]); setRecommendationError(true); }
    }).finally(() => {
      if (active) setRecommendationsLoading(false);
    });
    return () => { active = false; };
  }, [accepted, contest.ratingHistory, contest.submissions, queue.items, retry]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        setQueue({ items: readQueue(storageKey), error: null });
      } catch {
        setQueue(current => ({ ...current, error: STORAGE_ERROR }));
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey]);

  useEffect(() => {
    if (!queue.items.some(item => !item.solved && accepted.has(problemKey(item.contestId, item.index)))) return;
    try {
      const items = readQueue(storageKey).map(item => {
        if (item.solved || !accepted.has(problemKey(item.contestId, item.index))) return item;
        const firstAccepted = (contest.submissions ?? [])
          .filter(submission => submission.verdict === 'OK'
            && problemKey(submission.contestId ?? submission.problem.contestId ?? 0, submission.problem.index) === problemKey(item.contestId, item.index)
            && Number.isFinite(submission.creationTimeSeconds))
          .reduce<number | undefined>((earliest, submission) => earliest === undefined
            ? submission.creationTimeSeconds : Math.min(earliest, submission.creationTimeSeconds), undefined);
        return { ...item, solved: true, ...(firstAccepted === undefined ? {} : { solvedAt: firstAccepted * 1000 }) };
      });
      localStorage.setItem(storageKey, JSON.stringify(items));
      setQueue({ items, error: null });
    } catch {
      setQueue(current => ({ ...current, error: STORAGE_ERROR }));
    }
  }, [accepted, contest.submissions, queue.items, storageKey]);

  function updateQueue(update: (items: QueueItem[]) => QueueItem[]) {
    try {
      const items = update(readQueue(storageKey));
      localStorage.setItem(storageKey, JSON.stringify(items));
      setQueue({ items, error: null });
    } catch {
      setQueue(current => ({ ...current, error: STORAGE_ERROR }));
    }
  }

  function saveProblem(problem: PracticeProblem) {
    updateQueue(items => items.some(item => item.contestId === problem.contestId && item.index === problem.index)
      ? items
      : [...items, { ...problem, solved: false, savedAt: Date.now() }]);
  }

  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const savedThisWeek = queue.items.filter(item => item.savedAt !== undefined && item.savedAt >= weekStart && item.savedAt <= Date.now()).length;
  const solvedThisWeek = queue.items.filter(item => item.solvedAt !== undefined && item.solvedAt >= weekStart && item.solvedAt <= Date.now()).length;

  return (
    <>
      <LatestContestReview
        {...contest}
        practice={{
          save: saveProblem,
          isSaved: problem => queue.items.some(item => item.contestId === problem.contestId && item.index === problem.index),
        }}
      />
      <section aria-labelledby="practice-queue-title" className="mb-6 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:px-6">
        <h2 id="practice-queue-title" className="text-lg font-semibold">Practice queue</h2>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">Saved on this browser for this profile.</p>
        <div className="mt-4 rounded-xl bg-[rgb(var(--secondary))] p-3" aria-label="Practice progress over the past seven days">
          <h3 className="font-medium">Past 7 days</h3>
          <p className="mt-1 text-sm">{savedThisWeek} saved · {solvedThisWeek} solved{currentStreak !== undefined ? ` · ${currentStreak}-day activity streak` : ''}</p>
          {savedThisWeek === 0 && solvedThisWeek === 0 && <p className="mt-1 text-sm">Save a problem to start tracking your practice.</p>}
          {queue.items.some(item => item.savedAt === undefined || (item.solved && item.solvedAt === undefined)) && <p className="mt-1 text-sm">Older queue items have no recorded dates and may not appear in these counts.</p>}
          <p className="mt-1 text-sm">Counts include problems currently in your queue.</p>
        </div>
        {queue.error && <p role="alert" className="mt-2 text-sm text-[rgb(var(--destructive-text))]">{queue.error}</p>}
        <h3 className="mt-5 font-medium">Recommended next</h3>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">Problems near your current rating, with familiar topics preferred.</p>
        {historyIncomplete && <p className="mt-1 text-sm">Older submissions are not loaded, so some suggestions may already be solved.</p>}
        {recommendationError && <div role="alert" className="mt-2 text-sm">Could not load recommendations. <Button type="button" variant="outline" size="sm" onClick={() => setRetry(value => value + 1)}>Try again</Button></div>}
        {recommendationsLoading ? <p className="mt-2 text-sm" role="status">Finding problems…</p> : (
          <ul className="mt-2 divide-y divide-[rgb(var(--card-border))]">
            {recommendations.map(problem => (
              <li key={problemKey(problem.contestId!, problem.index)} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <a className="font-medium underline underline-offset-4" target="_blank" rel="noreferrer"
                    href={`https://codeforces.com/contest/${problem.contestId}/problem/${encodeURIComponent(problem.index)}`}>
                    {problem.index}. {problem.name}
                  </a>
                  <p className="text-sm text-[rgb(var(--muted-foreground))]">Rating {problem.rating}, near your {contest.ratingHistory?.at(-1)?.newRating ?? 800} target.</p>
                  <details className="text-sm text-[rgb(var(--muted-foreground))]">
                    <summary>Show topics</summary>
                    {problem.tags.join(', ') || 'No topics available'}
                  </details>
                </div>
                <Button variant="outline" size="sm" onClick={() => saveProblem({ contestId: problem.contestId!, index: problem.index, name: problem.name })}>Add to queue</Button>
              </li>
            ))}
            {!recommendationsLoading && !recommendationError && recommendations.length === 0 && <li className="py-2 text-sm text-[rgb(var(--muted-foreground))]">No recommendations available right now.</li>}
          </ul>
        )}
        {queue.items.length > 0 && onRefresh && <Button type="button" variant="outline" size="sm" onClick={onRefresh}>Refresh solved status</Button>}
        {queue.items.length === 0 ? (
          <p className="mt-3 text-sm text-[rgb(var(--muted-foreground))]">Save a missed problem from your latest contest to get started.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[rgb(var(--card-border))]">
            {queue.items.map(item => {
              const key = problemKey(item.contestId, item.index);
              const solved = item.solved || accepted.has(key);
              return (
                <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <a
                      href={'https://codeforces.com/contest/' + item.contestId + '/problem/' + encodeURIComponent(item.index)}
                      className="block wrap-anywhere font-medium underline underline-offset-4"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.contestId}{item.index}. {item.name}
                    </a>
                    <span className="text-sm text-[rgb(var(--muted-foreground))]">{solved ? 'Solved' : 'To do'}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={'Remove ' + item.name + ' from practice queue'}
                    onClick={() => updateQueue(items => items.filter(entry => problemKey(entry.contestId, entry.index) !== key))}
                  >
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

export function ContestPractice({ accountId, handle, historyIncomplete, onRefresh, currentStreak, ...contest }: ContestPracticeProps) {
  if (!accountId) return <LatestContestReview {...contest} onSignInToPractice={() => openAuthDialog()} />;

  const storageKey = 'cf-tracker-practice:' + encodeURIComponent(accountId) + ':' + encodeURIComponent(handle.toLowerCase());
  return <PracticeWorkspace key={storageKey} storageKey={storageKey} historyIncomplete={historyIncomplete} onRefresh={onRefresh} currentStreak={currentStreak} {...contest} />;
}
