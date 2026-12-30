import { lazy, Suspense, useEffect, useState } from 'react';
import { readTransfer, TRANSFER_TOPICS, TRANSFER_UPDATED, transferKey, type TransferProgress, type TransferTopic } from '@/features/practice/model/transferTask';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

const TransferChallenge = lazy(() => import('@/features/practice/components/TransferChallenge')
  .then(module => ({ default: module.TransferChallenge })));

const topicLabels = new Map(PRACTICE_TOPICS.map(topic => [topic.id, topic.title]));
topicLabels.set('graphs', 'Graphs');

function entries(scope: string): Partial<Record<TransferTopic, TransferProgress>> {
  const result: Partial<Record<TransferTopic, TransferProgress>> = {};
  for (const topic of TRANSFER_TOPICS) {
    const progress = readTransfer(scope, topic).progress;
    if (progress) result[topic] = progress;
  }
  return result;
}

function TransferEntry({ scope, topic, progress, now }: {
  scope: string; topic: TransferTopic; progress: TransferProgress; now: number;
}) {
  const [open, setOpen] = useState(false);
  const label = topicLabels.get(topic) ?? topic;
  const status = progress.completedAt !== null ? 'Completed' : now >= progress.dueAt ? 'Ready' : 'Due ' + new Date(progress.dueAt).toLocaleString();
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-2 font-medium text-[rgb(var(--primary))]">{label} transfer · {status}</summary>
    {open && <Suspense fallback={<p role="status">Loading transfer task…</p>}>
      <TransferChallenge learningKey={scope} topic={topic} />
    </Suspense>}
  </details>;
}

/** Returning to a transfer task leaves the learner's selected target unchanged. */
export default function TransferQueue({ learningKey }: { learningKey: string }) {
  const [progress, setProgress] = useState(() => entries(learningKey));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => { setProgress(entries(learningKey)); setNow(Date.now()); };
    const storage = (event: StorageEvent) => {
      if (event.key === null || TRANSFER_TOPICS.some(topic => event.key === transferKey(learningKey, topic))) refresh();
    };
    window.addEventListener('storage', storage); window.addEventListener(TRANSFER_UPDATED, refresh); window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('storage', storage); window.removeEventListener(TRANSFER_UPDATED, refresh); window.removeEventListener('focus', refresh); };
  }, [learningKey]);
  useEffect(() => {
    const upcoming = Object.values(progress).map(item => item.dueAt).filter(time => time > now);
    if (!upcoming.length) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.min(...upcoming) - now, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [progress, now]);
  if (!Object.keys(progress).length) return null;
  return <section aria-labelledby="transfer-queue-title" className="space-y-2 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <h3 id="transfer-queue-title" className="font-display text-xl font-semibold">Transfer practice</h3>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Return to scheduled coding tasks here. Your selected topic and difficulty stay unchanged.</p>
    {TRANSFER_TOPICS.map(topic => progress[topic] && <TransferEntry key={topic} scope={learningKey} topic={topic} progress={progress[topic]!} now={now} />)}
  </section>;
}
