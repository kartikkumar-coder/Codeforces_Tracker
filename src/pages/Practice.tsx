import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Code2, ListChecks, RefreshCw, Target, Trash2 } from 'lucide-react';
import { openAuthDialog } from '@/components/account/authDialogEvents';
import { Button } from '@/components/ui/Button';
import { cfApi, type PracticeQueueItem } from '@/lib/api';
import { toApiError } from '@/lib/apiError';
import { loadPracticeQueue, practiceQueueQueryKey, readLegacyPracticeQueue } from '@/lib/practiceQueue';
import { recommendPracticeProblems } from '@/lib/practiceRecommendations';
import { requestSolveNavigation, solvePath } from '@/lib/navigation';
import type { CFProblem, CFSubmission } from '@/types';

interface PracticeProps {
  accountId: string | null;
  handle: string;
  rating: number;
  selectedTarget: number | null;
  onTargetChange: (target: number) => void;
  submissions: readonly CFSubmission[] | null;
  submissionsLoading?: boolean;
  canLoadOlder: boolean;
}

const EMPTY_PROBLEMS: readonly CFProblem[] = [];

interface PracticeQueueSnapshot {
  handle: string;
  items: PracticeQueueItem[];
}

function problemKey(contestId: number, index: string): string {
  return String(contestId) + '/' + index;
}

function profileTarget(rating: number): number {
  const safeRating = Number.isFinite(rating) && rating > 0 ? rating : 800;
  return Math.max(800, Math.round(safeRating / 100) * 100);
}

function openSolver(event: React.MouseEvent<HTMLAnchorElement>, contestId: number, index: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  requestSolveNavigation(contestId, index);
}

function ratingOptions(problems: readonly CFProblem[]): number[] {
  const values = [...new Set(problems.flatMap((problem) =>
    problem.rating !== undefined && Number.isFinite(problem.rating) ? [problem.rating] : []
  ))].sort((a, b) => a - b);
  return values;
}

function closestRating(target: number, options: readonly number[]): number {
  return options.reduce((closest, candidate) =>
    Math.abs(candidate - target) < Math.abs(closest - target) ? candidate : closest
  , options[0] ?? 800);
}

function legacyKey(item: Pick<PracticeQueueItem, 'contestId' | 'index'>): string {
  return problemKey(item.contestId, item.index);
}

export function Practice({ accountId, handle, rating, selectedTarget, onTargetChange, submissions, submissionsLoading = false, canLoadOlder }: PracticeProps) {
  const queryClient = useQueryClient();
  const queueKey = practiceQueueQueryKey(accountId, handle);
  const [feedback, setFeedback] = useState<{ id: number; message: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [queueSyncError, setQueueSyncError] = useState<string | null>(null);
  const [failedSyncKey, setFailedSyncKey] = useState<string | null>(null);
  const [isSyncingSolved, setIsSyncingSolved] = useState(false);
  const syncAttemptedRef = useRef(new Set<string>());
  const legacyItems = useMemo(
    () => readLegacyPracticeQueue(accountId, handle),
    [accountId, handle]
  );

  const problemsetQuery = useQuery({
    queryKey: ['codeforces-problemset'],
    queryFn: () => cfApi.getProblems(),
  });
  const queueQuery = useQuery({
    queryKey: queueKey,
    queryFn: async () => ({
      handle,
      items: accountId ? await loadPracticeQueue(accountId, handle) : [],
    }),
    enabled: accountId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const problems = problemsetQuery.data?.problems ?? EMPTY_PROBLEMS;
  const availableRatings = useMemo(() => ratingOptions(problems), [problems]);
  const requestedTarget = selectedTarget ?? profileTarget(rating);
  const effectiveTarget = availableRatings.length ? closestRating(requestedTarget, availableRatings) : requestedTarget;
  const queueItems: PracticeQueueItem[] = queueQuery.data?.items ?? legacyItems;
  const queuedKeys = useMemo(
    () => new Set(queueItems.map(legacyKey)),
    [queueItems]
  );
  const solvedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const submission of submissions ?? []) {
      if (submission.verdict !== 'OK') continue;
      const contestId = submission.contestId ?? submission.problem.contestId;
      if (contestId !== undefined) keys.add(problemKey(contestId, submission.problem.index));
    }
    return keys;
  }, [submissions]);

  const recommendations = useMemo(
    () => submissions
      ? recommendPracticeProblems(problems, submissions, queueItems, effectiveTarget)
      : [],
    [effectiveTarget, problems, queueItems, submissions]
  );

  const addMutation = useMutation({
    mutationFn: (problem: Pick<CFProblem, 'contestId' | 'index' | 'name'>) => {
      if (!accountId || problem.contestId === undefined) {
        throw new Error('Sign in to sync your practice list across devices.');
      }
      return cfApi.savePractice(handle, {
        contestId: problem.contestId,
        index: problem.index,
        name: problem.name,
        solved: false,
        savedAt: Date.now(),
      });
    },
    onSuccess: (items: PracticeQueueItem[]) => {
      queryClient.setQueryData<PracticeQueueSnapshot>(queueKey, { handle, items });
      setActionError(null);
      setFeedback(previous => ({ id: (previous?.id ?? 0) + 1, message: 'Problem saved to your practice queue.' }));
    },
    onError: (error: unknown) => setActionError(toApiError(error).message),
  });

  const removeMutation = useMutation({
    mutationFn: (item: Pick<PracticeQueueItem, 'contestId' | 'index'>) =>
      cfApi.removePractice(handle, item.contestId, item.index),
    onSuccess: (items: PracticeQueueItem[]) => {
      queryClient.setQueryData<PracticeQueueSnapshot>(queueKey, { handle, items });
      setActionError(null);
      setFeedback(previous => ({ id: (previous?.id ?? 0) + 1, message: 'Problem removed from your practice queue.' }));
    },
    onError: (error: unknown) => setActionError(toApiError(error).message),
  });

  useEffect(() => {
    if (!accountId || !queueQuery.data || isSyncingSolved) return;
    const unsyncedSolved = queueItems.find((item) => !item.solved && solvedKeys.has(problemKey(item.contestId, item.index)));
    if (!unsyncedSolved) return;
    const itemKey = problemKey(unsyncedSolved.contestId, unsyncedSolved.index);
    if (syncAttemptedRef.current.has(itemKey)) return;
    syncAttemptedRef.current.add(itemKey);
    const solvedAtSeconds = (submissions ?? [])
      .filter((submission) => submission.verdict === 'OK'
        && problemKey(submission.contestId ?? submission.problem.contestId ?? 0, submission.problem.index) === itemKey
        && Number.isFinite(submission.creationTimeSeconds))
      .map((submission) => submission.creationTimeSeconds);
    setIsSyncingSolved(true);
    setQueueSyncError(null);
    void cfApi.markPracticeSolved(handle, {
      ...unsyncedSolved,
      solved: true,
      solvedAt: solvedAtSeconds.length ? Math.min(...solvedAtSeconds) * 1000 : null,
    }).then((items) => {
      queryClient.setQueryData<PracticeQueueSnapshot>(queueKey, { handle, items });
      setFailedSyncKey(null);
    }).catch(() => {
      setFailedSyncKey(itemKey);
      setQueueSyncError('A solved problem could not sync to your account queue. Retry to update it.');
    }).finally(() => setIsSyncingSolved(false));
  }, [accountId, failedSyncKey, handle, isSyncingSolved, queueItems, queueKey, queryClient, queueQuery.data, submissions, solvedKeys]);

  const completedCount = queueItems.filter(item => item.solved || solvedKeys.has(problemKey(item.contestId, item.index))).length;

  const syncError = queueQuery.error ? toApiError(queueQuery.error).message : null;
  const targetLabel = Number.isFinite(rating) && rating > 0
    ? 'Profile rating: ' + rating.toLocaleString()
    : 'Unrated profile · starting at 800';
  return (
    <div className="practice-workspace space-y-8">
      <section className="practice-intro overflow-hidden rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))]">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="border-l-4 border-[rgb(var(--primary))] p-5 sm:p-7 lg:p-8">
            <div className="flex items-center gap-2 text-sm text-[rgb(var(--muted-foreground))]">
              <Target aria-hidden="true" className="size-4 text-[rgb(var(--primary))]" />
              <span>{handle}</span>
            </div>
            <h2 className="mt-3 max-w-2xl font-display text-3xl font-semibold tracking-tight text-[rgb(var(--foreground))] sm:text-4xl">
              A focused set for your next session
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[rgb(var(--muted-foreground))]">
              Recommendations use the problems you have tried and the topics where you have the most room to grow.
            </p>
            <p className="mt-4 text-xs text-[rgb(var(--muted-foreground))]">{targetLabel}</p>
          </div>
          <div className="border-t border-[rgb(var(--card-border))] p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-6">
            <label htmlFor="practice-target" className="block text-sm font-semibold text-[rgb(var(--foreground))]">
              Target problem rating
            </label>
            <select
              id="practice-target"
              className="mt-2 min-h-11 w-full rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-base text-[rgb(var(--foreground))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--primary))]"
              value={effectiveTarget}
              disabled={problemsetQuery.isPending || !!problemsetQuery.error || availableRatings.length === 0}
              onChange={(event) => onTargetChange(Number(event.target.value))}
            >
              {(availableRatings.length ? availableRatings : [requestedTarget]).map((value) => (
                <option key={value} value={value}>{value.toLocaleString()}</option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-5 text-[rgb(var(--muted-foreground))]">
              Starts near the profile rating. Change it to make the set easier or harder.
            </p>
          </div>
        </div>
      </section>

      <section className="practice-section" aria-labelledby="practice-recommendations-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="practice-recommendations-title" className="text-xl font-semibold text-[rgb(var(--foreground))]">
              Recommended problems
            </h2>
            <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
              The shortlist favors weaker tags, then problems closest to your target.
            </p>
          </div>
          {!problemsetQuery.isPending && !problemsetQuery.error && submissions !== null && (
            <span className="text-sm text-[rgb(var(--muted-foreground))]">
              {recommendations.length} {recommendations.length === 1 ? 'problem' : 'problems'}
            </span>
          )}
        </div>

        {problemsetQuery.isPending && (
          <div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">
            Loading Codeforces problems…
          </div>
        )}
        {problemsetQuery.error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgb(var(--destructive))]/30 bg-[rgb(var(--destructive))]/5 p-4">
            <p className="text-sm text-[rgb(var(--destructive-text))]">
              {toApiError(problemsetQuery.error).message}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void problemsetQuery.refetch()}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Retry
            </Button>
          </div>
        )}
        {submissions === null && submissionsLoading && (
          <p role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">
            Loading submission history for recommendations…
          </p>
        )}
        {submissions === null && !submissionsLoading && (
          <p role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">
            Submission history is unavailable, so tailored recommendations cannot be calculated yet.
          </p>
        )}
        {submissions !== null && !problemsetQuery.isPending && !problemsetQuery.error && recommendations.length === 0 && (
          <p className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">
            No new problems match this set. Try another rating target or load more submission history.
          </p>
        )}

        {recommendations.length > 0 && (
          <ol className="divide-y divide-[rgb(var(--card-border))] overflow-hidden rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))]">
            {recommendations.map(({ problem, reason }, index) => {
              const contestId = problem.contestId;
              if (contestId === undefined) return null;
              const saved = queuedKeys.has(problemKey(contestId, problem.index));
              return (
                <li key={problemKey(contestId, problem.index)} className="practice-row flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="flex min-w-0 items-start gap-4">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full border border-[rgb(var(--primary))]/30 bg-[rgb(var(--primary))]/10 text-sm font-semibold text-[rgb(var(--primary))]">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <a
                        href={solvePath(contestId, problem.index)}
                        onClick={(event) => openSolver(event, contestId, problem.index)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-full items-center gap-2 font-semibold text-[rgb(var(--foreground))] underline decoration-[rgb(var(--card-border))] underline-offset-4 hover:decoration-[rgb(var(--primary))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
                      >
                        <span className="break-words">{problem.index}. {problem.name}</span>
                        <Code2 aria-hidden="true" className="size-4 shrink-0 text-[rgb(var(--primary))]" />
                      </a>
                      <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
                        Rating {problem.rating?.toLocaleString()} · {problem.tags.slice(0, 3).join(', ') || 'mixed topics'}
                      </p>
                      <p className="mt-1 text-xs font-medium text-[rgb(var(--primary))]">{reason}</p>
                    </div>
                  </div>
                  {accountId ? (
                    <Button
                      type="button"
                      variant={saved ? 'ghost' : 'outline'}
                      size="sm"
                      className="min-h-11 shrink-0"
                      disabled={saved || addMutation.isPending}
                      onClick={() => addMutation.mutate(problem)}
                    >
                      {saved ? <CheckCircle2 aria-hidden="true" className="size-4" /> : <ListChecks aria-hidden="true" className="size-4" />}
                      {saved ? 'In your queue' : 'Save to practice'}
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0" onClick={() => openAuthDialog()}>
                      Sign in to save
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {canLoadOlder && (
          <p className="mt-3 text-xs text-[rgb(var(--muted-foreground))]">
            These suggestions use the loaded submission window. Load older submissions to improve solved-problem coverage.
          </p>
        )}
      </section>

      {feedback && (
        <p key={feedback.id} role="status" className="motion-feedback rounded-xl border border-[rgb(var(--success))]/30 bg-[rgb(var(--success))]/5 px-4 py-2 text-sm text-[rgb(var(--foreground))]">
          {feedback.message}
        </p>
      )}

      <section className="practice-section" aria-labelledby="practice-queue-title">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 id="practice-queue-title" className="text-xl font-semibold text-[rgb(var(--foreground))]">
              Your practice queue
            </h2>
            <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
              Saved problems stay here until you remove them.
            </p>
          </div>
          <ListChecks aria-hidden="true" className="size-5 text-[rgb(var(--primary))]" />
        </div>

        {queueItems.length > 0 && (
          <div className="mb-4">
            <div className="mb-1.5 text-xs text-[rgb(var(--muted-foreground))]">{completedCount} of {queueItems.length} solved</div>
            <div role="progressbar" aria-label="Practice queue completion" aria-valuemin={0} aria-valuemax={queueItems.length} aria-valuenow={completedCount} className="h-1.5 overflow-hidden rounded-full bg-[rgb(var(--muted))]">
              <div className="practice-progress__fill h-full w-full rounded-full bg-[rgb(var(--success))]" style={{ transform: `scaleX(${completedCount / queueItems.length})` }} />
            </div>
          </div>
        )}

        {!accountId ? (
          <div className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-6">
            <p className="text-sm text-[rgb(var(--muted-foreground))]">
              Sign in to keep your practice list in sync across devices.
            </p>
            <Button type="button" variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => openAuthDialog()}>
              Sign in to sync
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))]">
            {queueQuery.isPending && (
              <p role="status" className="p-5 text-sm text-[rgb(var(--muted-foreground))]">Loading your saved problems…</p>
            )}
            {syncError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgb(var(--card-border))] bg-[rgb(var(--warning))]/10 p-4">
                <p className="text-sm text-[rgb(var(--warning-text))]">
                  Queue sync failed. The saved copy on this browser is shown when available.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => void queueQuery.refetch()}>
                  Retry sync
                </Button>
              </div>
            )}
            {actionError && (
              <p role="alert" className="border-b border-[rgb(var(--card-border))] px-4 py-3 text-sm text-[rgb(var(--destructive-text))]">
                {actionError}
              </p>
            )}
            {queueSyncError && (
              <div role="alert" className="border-b border-[rgb(var(--card-border))] px-4 py-3 text-sm text-[rgb(var(--warning-text))]">
                {queueSyncError}{' '}
                <button type="button" className="underline underline-offset-2" onClick={() => {
                  if (failedSyncKey) syncAttemptedRef.current.delete(failedSyncKey);
                  setFailedSyncKey(null);
                  setQueueSyncError(null);
                }}>Retry sync</button>
              </div>
            )}
            {!queueQuery.isPending && !queueQuery.error && queueItems.length === 0 && (
              <p className="p-5 text-sm text-[rgb(var(--muted-foreground))]">
                Your queue is empty. Save a recommendation or a missed contest problem to start.
              </p>
            )}
            {queueItems.length > 0 && (
              <ul className="divide-y divide-[rgb(var(--card-border))]">
                {queueItems.map((item) => {
                  const solved = item.solved || solvedKeys.has(problemKey(item.contestId, item.index));
                  return (
                    <li key={problemKey(item.contestId, item.index)} className="practice-row flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                      <div className="min-w-0">
                        <a
                          href={solvePath(item.contestId, item.index)}
                          onClick={(event) => openSolver(event, item.contestId, item.index)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-2 font-medium text-[rgb(var(--foreground))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
                        >
                          <span className="break-words">{item.contestId}{item.index}. {item.name}</span>
                            <Code2 aria-hidden="true" className="size-4 shrink-0 text-[rgb(var(--primary))]" />
                        </a>
                        <p className="mt-1 flex items-center gap-1.5 text-sm text-[rgb(var(--muted-foreground))]">
                          {solved && <CheckCircle2 aria-hidden="true" className="size-4 text-[rgb(var(--success))]" />}
                          {solved ? 'Solved' : 'To do'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 shrink-0"
                        disabled={removeMutation.isPending}
                        aria-label={'Remove ' + item.name + ' from practice queue'}
                        onClick={() => removeMutation.mutate(item)}
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                        Remove
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
