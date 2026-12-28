import { useEffect, useMemo, useState } from 'react';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import {
  CHECKPOINT_UPDATED_EVENT, checkpointNextDue, checkpointStorageKey, getCheckpointSuggestions, readCheckpoint,
  type CheckpointProgress,
} from '@/features/practice/model/topicCheckpoint';

interface CheckpointReviewQueueProps {
  learningKey: string;
  skippedTopicIds: readonly string[];
  onOpen: (topicId: string) => void;
}

function readEntries(learningKey: string): Map<string, CheckpointProgress> {
  const entries = new Map<string, CheckpointProgress>();
  for (const topic of PRACTICE_TOPICS) {
    const progress = readCheckpoint(checkpointStorageKey(learningKey, topic.id)).progress;
    if (progress) entries.set(topic.id, progress);
  }
  return entries;
}

/** Local-only suggestions never replace the learner's chosen topic or difficulty. */
export default function CheckpointReviewQueue({ learningKey, skippedTopicIds, onOpen }: CheckpointReviewQueueProps) {
  const [entries, setEntries] = useState(() => readEntries(learningKey));
  const [now, setNow] = useState(Date.now);
  const suggestions = useMemo(() => getCheckpointSuggestions(entries, now, skippedTopicIds), [entries, now, skippedTopicIds]);

  useEffect(() => {
    const refresh = () => { setEntries(readEntries(learningKey)); setNow(Date.now()); };
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(learningKey + ':checkpoint-v1:')
        || event.key.startsWith(learningKey + ':checkpoint-v2:')) refresh();
    };
    window.addEventListener('storage', storage);
    window.addEventListener(CHECKPOINT_UPDATED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener(CHECKPOINT_UPDATED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [learningKey]);

  useEffect(() => {
    const upcoming = [...entries.values()].map(checkpointNextDue).filter((time): time is number => time !== null && time > now);
    if (!upcoming.length) return;
    const timeout = window.setTimeout(() => setNow(Date.now()), Math.min(Math.min(...upcoming) - now, 2_147_483_647));
    return () => window.clearTimeout(timeout);
  }, [entries, now]);

  if (!suggestions.length) return null;
  const list = (from: number, to?: number) => suggestions.slice(from, to).map(suggestion => {
    const title = PRACTICE_TOPICS.find(topic => topic.id === suggestion.topicId)?.title ?? suggestion.topicId;
    return <li key={suggestion.topicId} className="flex flex-wrap items-center justify-between gap-2">
      <span>{title} · {suggestion.kind === 'review' ? 'Review missed ideas' : 'Repeat check due'}</span>
      <button type="button" onClick={() => onOpen(suggestion.topicId)}
        className="min-h-11 rounded-lg px-3 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
        Open {title}
      </button>
    </li>;
  });
  return <section aria-labelledby="checkpoint-review-title" className="space-y-2 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <h3 id="checkpoint-review-title" className="font-display text-xl font-semibold">Recall to revisit</h3>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Suggestions from your local checkpoints. Your topic and difficulty never change automatically.</p>
    <ul className="space-y-1 text-sm">{list(0, 3)}</ul>
    {suggestions.length > 3 && <details>
      <summary className="cursor-pointer text-sm text-[rgb(var(--primary))]">More suggestions ({suggestions.length - 3})</summary>
      <ul className="space-y-1 text-sm">{list(3)}</ul>
    </details>}
  </section>;
}
