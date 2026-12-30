import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Code2, ListChecks, Target, Trash2 } from 'lucide-react';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { PracticeLearningPath } from '@/features/practice/components/PracticeLearningPath';
import { Button } from '@/shared/components/ui/Button';
import { cfApi, type PracticeQueueItem } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';
import { loadPracticeQueue, practiceQueueQueryKey, readLegacyPracticeQueue } from '@/features/practice/model/queue';
import { requestNavigation, requestSolveNavigation, solvePath } from '@/app/navigation';
import { requestedTopic, requestedTopicLevel } from '@/features/practice/model/topicRequest';
import { focusPracticeSection } from '@/features/practice/components/revealPracticeSection';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { fetchTopicCatalog } from '@/features/practice/model/topicCatalog';
import type { MasteryLevel } from '@/features/practice/model/mastery';
import type { CFProblem, CFSubmission } from '@/shared/types';

interface PracticeProps {
  accountId: string | null;
  handle: string;
  rating: number;
  selectedTarget: number | null;
  onTargetChange: (target: number | null) => void;
  submissions: readonly CFSubmission[] | null;
  submissionsLoading?: boolean;
  onRetryHistory?: () => void;
  onRefreshHistory?: () => Promise<boolean>;
  historyStale?: boolean;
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

export function Practice(props: PracticeProps) {
  return <PracticeWorkspace key={JSON.stringify([props.accountId, props.handle.toLowerCase()])} {...props} />;
}

function PracticeWorkspace({ accountId, handle, rating, selectedTarget, onTargetChange, submissions, submissionsLoading = false, onRetryHistory, onRefreshHistory, historyStale, canLoadOlder }: PracticeProps) {
  const queryClient = useQueryClient();
  const queueKey = practiceQueueQueryKey(accountId, handle);
  const [feedback, setFeedback] = useState<{ id: number; message: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [queueSyncError, setQueueSyncError] = useState<string | null>(null);
  const [failedSyncKey, setFailedSyncKey] = useState<string | null>(null);
  const [isSyncingSolved, setIsSyncingSolved] = useState(false);
  const [catalogScope, setCatalogScope] = useState<{ topicId: string; level: MasteryLevel; fullTopic: boolean } | null>(() => {
    const topicId = requestedTopic(window.location.pathname, window.location.search);
    const level = requestedTopicLevel(window.location.pathname, window.location.search);
    return topicId && level ? { topicId, level, fullTopic: false } : null;
  });
  const requestCatalog = useCallback((topicId: string, level: MasteryLevel, fullTopic: boolean) => {
    setCatalogScope(current => current?.topicId === topicId && current.level === level && current.fullTopic === fullTopic
      ? current : { topicId, level, fullTopic });
  }, []);
  const [fullBankRequested, setFullBankRequested] = useState(false);
  const requestFullBank = useCallback(() => setFullBankRequested(true), []);
  const syncAttemptedRef = useRef(new Set<string>());
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!['practice-home-title', 'daily-training-title', 'return-practice-title', 'review-queue-title'].includes(id)) return;
    const target = document.getElementById(id) ?? document.getElementById('practice-home-title');
    if (target && focusPracticeSection(target.id)) target.scrollIntoView?.({ block: 'start' });
  }, []);
  const legacyItems = useMemo(
    () => readLegacyPracticeQueue(accountId, handle),
    [accountId, handle]
  );

  const topic = PRACTICE_TOPICS.find(item => item.id === catalogScope?.topicId);
  const catalogLevel = catalogScope?.level ?? null;
  const catalogQuery = useQuery({
    queryKey: ['practice-topic-catalog', topic?.id, catalogLevel],
    queryFn: ({ signal }) => fetchTopicCatalog(topic!, signal, catalogLevel ?? undefined),
    enabled: !!topic,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const problemsetQuery = useQuery({
    queryKey: ['codeforces-practice-problemset'],
    queryFn: () => cfApi.getProblems('practice'),
    enabled: fullBankRequested || (catalogQuery.isError && !catalogQuery.data),
    retry: false,
  });
  // Review follow-ups can use other levels. Fetch the complete topic only
  // after the selected level is ready, without delaying the daily plan.
  const reviewCatalogQuery = useQuery({
    queryKey: ['practice-topic-catalog', topic?.id, null],
    queryFn: ({ signal }) => fetchTopicCatalog(topic!, signal),
    enabled: !!topic && !!catalogScope?.fullTopic && !!catalogQuery.data && !problemsetQuery.data,
    retry: false,
    staleTime: 5 * 60 * 1000,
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

  const fullBank = problemsetQuery.data;
  const catalog = catalogQuery.data;
  const problems = fullBank?.problems ?? catalog?.problems ?? EMPTY_PROBLEMS;
  const waitingForProblems = !fullBank && !catalog && (!catalogScope || catalogQuery.isPending
    || (catalogQuery.isError && problemsetQuery.isPending));
  const problemError = !fullBank && !catalog && catalogQuery.isError ? problemsetQuery.error : null;
  const requestedTarget = selectedTarget ?? profileTarget(rating);
  const queueItems: PracticeQueueItem[] = queueQuery.data?.items ?? legacyItems;
  const solvedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const submission of submissions ?? []) {
      if (submission.verdict !== 'OK') continue;
      const contestId = submission.contestId ?? submission.problem.contestId;
      if (contestId !== undefined) keys.add(problemKey(contestId, submission.problem.index));
    }
    return keys;
  }, [submissions]);


  const addMutation = useMutation({
    mutationFn: (problem: Pick<CFProblem, 'contestId' | 'index' | 'name'>) => {
      if (!accountId || problem.contestId === undefined) {
        throw new Error('Sign in to sync your practice list across devices.');
      }
      return cfApi.savePractice(handle, accountId, {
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
    mutationFn: (item: Pick<PracticeQueueItem, 'contestId' | 'index'>) => {
      if (!accountId) throw new Error('Sign in to manage your practice queue.');
      return cfApi.removePractice(handle, accountId, item.contestId, item.index);
    },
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
    void cfApi.markPracticeSolved(handle, accountId, {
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
  const targetLabel = selectedTarget !== null ? 'Selected difficulty ' + selectedTarget.toLocaleString()
    : !handle ? 'Starting difficulty ' + requestedTarget.toLocaleString() : Number.isFinite(rating) && rating > 0
    ? 'Profile rating: ' + rating.toLocaleString()
    : 'Unrated profile · starting at 800';
  return (
    <div className="practice-workspace space-y-8">
      <section aria-label="Learning profile" className="practice-intro overflow-hidden rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-[rgb(var(--primary))] p-4 sm:px-6">
          <div className="flex items-start gap-3">
            <Target aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[rgb(var(--primary))]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[rgb(var(--foreground))]">{handle || 'Guest learning path'}</h2>
              <p className="text-sm text-[rgb(var(--muted-foreground))]">{targetLabel} · progress saved in this browser</p>
            </div>
          </div>
          {!handle && <button type="button" onClick={() => requestNavigation('search')}
            className="min-h-11 text-sm text-[rgb(var(--primary))] underline">Connect a Codeforces profile</button>}
        </div>
      </section>

      <PracticeLearningPath
        initialTopic={requestedTopic(window.location.pathname, window.location.search)}
        initialLevel={requestedTopicLevel(window.location.pathname, window.location.search)}
        accountId={accountId}
        handle={handle}
        hasProfile={Boolean(handle)}
        target={requestedTarget}
        customTarget={selectedTarget !== null}
        onTargetChange={onTargetChange}
        problems={problems}
        topicScoped={!fullBank}
        catalogTopicId={catalogScope?.topicId ?? null}
        catalogLevelId={catalogLevel}
        reviewProblems={fullBank?.problems ?? reviewCatalogQuery.data?.problems}
        reviewCatalogError={reviewCatalogQuery.isError && !reviewCatalogQuery.data}
        onRetryReviewCatalog={() => { void reviewCatalogQuery.refetch(); }}
        onTopicNeeded={requestCatalog}
        onRequestFullBank={requestFullBank}
        fullBankFailed={problemsetQuery.isError && !fullBank}
        onRetryFullBank={() => { void problemsetQuery.refetch(); }}
        problemsLoading={waitingForProblems}
        problemsFailed={!!problemError}
        problemsStale={!!(fullBank?.stale || catalog?.stale || (fullBank && problemsetQuery.error) || (catalog && catalogQuery.error))}
        problemsFetching={problemsetQuery.isFetching || catalogQuery.isFetching}
        problemError={problemError ? toApiError(problemError).message : null}
        onRetryProblems={async () => {
          const catalogResult = await catalogQuery.refetch();
          if (!catalogResult.isError && !catalogResult.data?.stale) return true;
          if (catalogResult.data) return false;
          const result = await problemsetQuery.refetch();
          return !result.isError && !result.data?.stale;
        }}
        submissions={submissions}
        submissionsLoading={submissionsLoading}
        onRetryHistory={onRetryHistory}
        onRefreshHistory={onRefreshHistory}
        historyStale={historyStale}
        canLoadOlder={canLoadOlder}
        queued={queueItems}
        onSave={(problem) => addMutation.mutate(problem)}
        saving={addMutation.isPending}
      />
      {canLoadOlder && <p className="text-xs text-[rgb(var(--muted-foreground))]">
        Loading older submissions can improve the topic progress shown here.
      </p>}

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
