import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { cfApi, type PracticeQueueItem } from '@/shared/api/api';
import type { CFProblem } from '@/shared/types';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { Button } from '@/shared/components/ui/Button';
import { LatestContestReview, type PracticeProblem } from '@/features/analytics/components/overview/LatestContestReview';
import { requestSolveNavigation, solvePath } from '@/app/navigation';

interface QueueItem extends PracticeProblem {
  solved: boolean;
  savedAt?: number | null;
  solvedAt?: number | null;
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

function openSolver(event: React.MouseEvent<HTMLAnchorElement>, contestId: number, index: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  requestSolveNavigation(contestId, index);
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

function PracticeWorkspace({ storageKey, accountId, handle, historyIncomplete, onRefresh, currentStreak, ...contest }: ContestProps & { storageKey: string; accountId: string; handle: string; historyIncomplete?: boolean; onRefresh?: () => void; currentStreak?: number }) {
  const [queue, setQueue] = useState<{ items: QueueItem[]; error: string | null }>({ items: [], error: null });
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [busy, setBusy] = useState(false);
  const [localItems, setLocalItems] = useState<QueueItem[]>([]);
  const [reload, setReload] = useState(0);
  const refreshPending = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadingQueue(true);
    setQueue(current => ({ ...current, error: null }));
    try { setLocalItems(readQueue(storageKey)); }
    catch { setQueue(current => ({ ...current, error: STORAGE_ERROR })); }
    void cfApi.listPractice(handle, accountId).then(items => {
      if (!active) return;
      if (!Array.isArray(items) || !items.every(isQueueItem)) {
        setQueue(current => ({ ...current, items: [], error: 'The server returned invalid practice queue data. Reload to try again.' }));
        return;
      }
      setQueue(current => ({ ...current, items, error: null }));
    }).catch(() => {
      if (active) setQueue(current => ({ ...current, error: 'Could not load your practice queue. Try again.' }));
    }).finally(() => { if (active) setLoadingQueue(false); });
    return () => { active = false; };
  }, [accountId, handle, storageKey, reload]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (busy || loadingQueue) {
        refreshPending.current = true;
      } else {
        setReload(value => value + 1);
      }
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [busy, loadingQueue]);

  useEffect(() => {
    if (!busy && !loadingQueue && refreshPending.current) {
      refreshPending.current = false;
      setReload(value => value + 1);
    }
  }, [busy, loadingQueue]);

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
      const topicScore = (problem: CFProblem) => Math.max(0, ...(problem.tags ?? []).map(tag => tagCounts.get(tag) ?? 0));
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

  async function saveProblem(problem: PracticeProblem) {
    if (busy || loadingQueue) return;
    setBusy(true);
    try {
      const items = await cfApi.savePractice(handle, accountId, { ...problem, solved: false, savedAt: Date.now() });
      setQueue({ items, error: null });
    } catch {
      setQueue(current => ({ ...current, error: 'Could not save the problem. Try again.' }));
    } finally { setBusy(false); }
  }

  async function removeProblem(item: QueueItem) {
    if (busy || loadingQueue) return;
    setBusy(true);
    try {
      const items = await cfApi.removePractice(handle, accountId, item.contestId, item.index);
      setQueue({ items, error: null });
    } catch {
      setQueue(current => ({ ...current, error: 'Could not remove the problem. Try again.' }));
    } finally { setBusy(false); }
  }

  async function importLocalItems() {
    if (busy || loadingQueue) return;
    setBusy(true);
    try {
      let items: PracticeQueueItem[] = queue.items;
      for (const item of localItems) items = await cfApi.savePractice(handle, accountId, item);
      setQueue({ items, error: null });
      localStorage.removeItem(storageKey);
      setLocalItems([]);
    } catch {
      setQueue(current => ({ ...current, error: 'Import did not finish. Your browser queue is still available. Try again.' }));
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (loadingQueue || busy || queue.error) return;
    const item = queue.items.find(entry => !entry.solved && accepted.has(problemKey(entry.contestId, entry.index)));
    if (!item) return;
    const times = (contest.submissions ?? []).filter(submission => submission.verdict === 'OK'
      && problemKey(submission.contestId ?? submission.problem.contestId ?? 0, submission.problem.index) === problemKey(item.contestId, item.index)
      && Number.isFinite(submission.creationTimeSeconds)).map(submission => submission.creationTimeSeconds);
    setBusy(true);
    void cfApi.markPracticeSolved(handle, accountId, { ...item, solved: true, solvedAt: times.length ? Math.min(...times) * 1000 : null })
      .then(items => setQueue({ items, error: null }))
      .catch(() => setQueue(current => ({ ...current, error: 'Could not sync solved status. Refresh to retry.' })))
      .finally(() => setBusy(false));
  }, [accepted, accountId, busy, contest.submissions, handle, loadingQueue, queue.error, queue.items]);

  const [progress, setProgress] = useState<{ saved: number; solved: number } | null>(null);
  const [progressError, setProgressError] = useState(false);
  useEffect(() => {
    if (loadingQueue || busy) return;
    let active = true;
    setProgressError(false);
    void cfApi.getPracticeProgress(handle, accountId).then(data => {
      if (active) setProgress(data);
    }).catch(() => {
      if (active) { setProgress(null); setProgressError(true); }
    });
    return () => { active = false; };
  }, [accountId, handle, queue.items, loadingQueue, busy]);

  return (
    <>
      <LatestContestReview
        {...contest}
        practice={{
          save: problem => void saveProblem(problem),
          isSaved: problem => queue.items.some(item => item.contestId === problem.contestId && item.index === problem.index),
        }}
      />
      <section aria-labelledby="practice-queue-title" className="mb-6 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:px-6">
        <h2 id="practice-queue-title" className="text-lg font-semibold">Practice queue</h2>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">Saved to your account for this profile.</p>
        <div className="mt-4 rounded-xl bg-[rgb(var(--secondary))] p-3" aria-label="Practice progress over the past seven days">
          <h3 className="font-medium">Past 7 days</h3>
          {progress ? <p className="mt-1 text-sm">{progress.saved} saved · {progress.solved} solved{currentStreak !== undefined ? ` · ${currentStreak}-day activity streak` : ''}</p> : <p className="mt-1 text-sm">{progressError ? 'Practice progress is unavailable. Reload the queue to try again.' : 'Loading practice progress…'}</p>}
          {progress && progress.saved === 0 && progress.solved === 0 && <p className="mt-1 text-sm">Save a problem to start tracking your practice.</p>}
          {queue.items.some(item => item.savedAt == null || (item.solved && item.solvedAt == null)) && <p className="mt-1 text-sm">Older queue items have no recorded dates and may not appear in these counts.</p>}
        </div>
        {queue.error && <div role="alert" className="mt-2 text-sm text-[rgb(var(--destructive-text))]">{queue.error} {loadingQueue ? null : <Button type="button" variant="outline" size="sm" onClick={() => setReload(value => value + 1)}>Reload queue</Button>}</div>}
        {loadingQueue && <p role="status">Loading practice queue…</p>}
        {localItems.length > 0 && <div className="mt-2"><p className="text-sm">This browser has {localItems.length} saved problems available to import.</p><Button type="button" size="sm" variant="outline" disabled={busy || loadingQueue} onClick={() => void importLocalItems()}>Import browser queue</Button></div>}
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
                    href={solvePath(problem.contestId!, problem.index)}
                    onClick={event => openSolver(event, problem.contestId!, problem.index)}>
                    {problem.index}. {problem.name}
                  </a>
                  <p className="text-sm text-[rgb(var(--muted-foreground))]">Rating {problem.rating}, near your {contest.ratingHistory?.at(-1)?.newRating ?? 800} target.</p>
                  <details className="text-sm text-[rgb(var(--muted-foreground))]">
                    <summary>Show topics</summary>
                    {(problem.tags ?? []).join(', ') || 'No topics available'}
                  </details>
                </div>
                <Button variant="outline" size="sm" disabled={busy || loadingQueue} onClick={() => void saveProblem({ contestId: problem.contestId!, index: problem.index, name: problem.name })}>Add to queue</Button>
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
                      href={solvePath(item.contestId, item.index)}
                      onClick={event => openSolver(event, item.contestId, item.index)}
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
                    disabled={busy || loadingQueue}
                    onClick={() => void removeProblem(item)}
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
  return <PracticeWorkspace key={storageKey} storageKey={storageKey} accountId={accountId} handle={handle} historyIncomplete={historyIncomplete} onRefresh={onRefresh} currentStreak={currentStreak} {...contest} />;
}
