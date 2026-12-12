import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { openAuthDialog } from '@/components/account/authDialogEvents';
import { Button } from '@/components/ui/Button';
import { LatestContestReview, type PracticeProblem } from './LatestContestReview';

interface QueueItem extends PracticeProblem {
  solved: boolean;
}

type ContestProps = Pick<ComponentProps<typeof LatestContestReview>, 'ratingHistory' | 'contests' | 'submissions'>;

interface ContestPracticeProps extends ContestProps {
  accountId: string | null;
  handle: string;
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

function PracticeWorkspace({ storageKey, ...contest }: ContestProps & { storageKey: string }) {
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
      const items = readQueue(storageKey).map(item =>
        !item.solved && accepted.has(problemKey(item.contestId, item.index)) ? { ...item, solved: true } : item
      );
      localStorage.setItem(storageKey, JSON.stringify(items));
      setQueue({ items, error: null });
    } catch {
      setQueue(current => ({ ...current, error: STORAGE_ERROR }));
    }
  }, [accepted, queue.items, storageKey]);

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
      : [...items, { ...problem, solved: false }]);
  }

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
        {queue.error && <p role="alert" className="mt-2 text-sm text-[rgb(var(--destructive-text))]">{queue.error}</p>}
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

export function ContestPractice({ accountId, handle, ...contest }: ContestPracticeProps) {
  if (!accountId) return <LatestContestReview {...contest} onSignInToPractice={() => openAuthDialog()} />;

  const storageKey = 'cf-tracker-practice:' + encodeURIComponent(accountId) + ':' + encodeURIComponent(handle.toLowerCase());
  return <PracticeWorkspace key={storageKey} storageKey={storageKey} {...contest} />;
}
