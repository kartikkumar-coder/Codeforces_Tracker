import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@/shared/components/ui/Button';
import type { PracticeTopic } from '@/features/practice/model/curriculum';
import { MASTERY_LEVELS, masteryBand, masteryRange, type MasteryLevel } from '@/features/practice/model/mastery';
import { getTopicProblemBank, type PracticeRecord, type TopicBankProblem, type TopicProblemStatus } from '@/features/practice/model/learning';
import { reviewKey, type ReviewProblem, type ReviewSource } from '@/features/practice/model/reviewScheduler';
import { requestSolveNavigation, solvePath } from '@/app/navigation';
import type { CFProblem, CFSubmission } from '@/shared/types';

const PAGE_SIZE = 20;
const statusLabels: Record<TopicProblemStatus, string> = {
  solved: 'Accepted on Codeforces', practiced: 'Practiced in browser', saved: 'In your queue',
  attempted: 'Attempted', unmarked: 'Unmarked',
};

interface TopicProblemBankProps {
  topic: PracticeTopic;
  level: MasteryLevel;
  target: number;
  problems: readonly CFProblem[];
  submissions: readonly CFSubmission[] | null;
  queued: readonly Pick<CFProblem, 'contestId' | 'index'>[];
  records: readonly PracticeRecord[];
  canSave: boolean;
  saving: boolean;
  onSave: (problem: CFProblem) => void;
  onRecord: (problem: TopicBankProblem['problem']) => void;
  reviewKeys: ReadonlySet<string>;
  onReview: (problem: ReviewProblem, source: ReviewSource) => void;
  onLog: (problem: ReviewProblem) => void;
}

export function TopicProblemBank({
  topic, level, target, problems, submissions, queued, records, canSave, saving, onSave, onRecord, reviewKeys, onReview, onLog,
}: TopicProblemBankProps) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const bank = useMemo(() => getTopicProblemBank(topic, target, problems, submissions ?? [], queued, records),
    [topic, target, problems, submissions, queued, records]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return bank.filter(({ problem, status: state }) => {
      const id = String(problem.contestId) + problem.index;
      if (query && !id.toLowerCase().includes(query) && !problem.name.toLowerCase().includes(query)) return false;
      if (masteryBand(topic, problem.rating) !== level) return false;
      const complete = state === 'solved' || state === 'practiced';
      return status === 'all' || (status === 'complete' ? complete : !complete);
    });
  }, [bank, search, level, status, topic]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const start = currentPage * PAGE_SIZE;
  const changePage = (next: number) => {
    setPage(next);
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: 'start' });
  };
  const open = (event: MouseEvent<HTMLAnchorElement>, id: number, index: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestSolveNavigation(id, index);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:p-6"
      aria-labelledby="topic-bank-title">
      <div>
        <h4 id="topic-bank-title" ref={heading} tabIndex={-1} className="text-lg font-semibold text-[rgb(var(--foreground))]">
          {topic.title} problem bank
        </h4>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
          {MASTERY_LEVELS.find(item => item.id === level)?.label} · Rating {masteryRange(topic, level)}. Uncompleted problems near your target appear first.
        </p>
        {submissions === null && <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
          Codeforces history is unavailable, so completion may be incomplete.
        </p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]">
        <label className="text-sm font-medium text-[rgb(var(--foreground))]">
          Search problems
          <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }}
            placeholder="Name or problem ID" className="mt-1 min-h-11 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-base" />
        </label>
        <label className="text-sm font-medium text-[rgb(var(--foreground))]">
          Progress
          <select value={status} onChange={event => { setStatus(event.target.value); setPage(0); }}
            className="mt-1 min-h-11 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-base">
            <option value="all">All problems</option>
            <option value="remaining">Not completed</option>
            <option value="complete">Completed</option>
          </select>
        </label>
      </div>
      <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">
        {filtered.length ? 'Showing ' + (start + 1) + '–' + Math.min(start + PAGE_SIZE, filtered.length) + ' of ' + filtered.length.toLocaleString()
          : 'No matching problems'}
      </p>
      {filtered.length > 0 && <ul className="divide-y divide-[rgb(var(--card-border))] border-y border-[rgb(var(--card-border))]">
        {filtered.slice(start, start + PAGE_SIZE).map(({ problem, status: state }) => (
          <li key={problem.contestId + '/' + problem.index} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <a href={solvePath(problem.contestId, problem.index)} target="_blank" rel="noreferrer"
                onClick={event => open(event, problem.contestId, problem.index)}
                className="break-words font-medium text-[rgb(var(--foreground))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
                {problem.contestId}{problem.index}. {problem.name}
              </a>
              <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
                Rating {problem.rating.toLocaleString()} · {statusLabels[state]}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canSave && <Button type="button" variant="outline" size="sm" disabled={state === 'saved' || saving || state === 'solved'}
                aria-label={'Save ' + problem.contestId + problem.index + ' to practice'}
                onClick={() => onSave(problem)}>{state === 'saved' ? 'In your queue' : 'Save'}</Button>}
              {state !== 'solved' && state !== 'practiced' && <button type="button" onClick={() => onRecord(problem)}
                className="min-h-11 rounded-lg px-2 text-sm text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
                Mark practiced in this browser
              </button>}
              <button type="button" disabled={reviewKeys.has(reviewKey(problem))}
                onClick={() => onReview(problem, state === 'solved' ? 'accepted' : state === 'practiced' ? 'self-reported' : 'manual')}
                aria-label={'Add ' + problem.contestId + problem.index + ' to review'}
                className="min-h-11 rounded-lg px-2 text-sm text-[rgb(var(--primary))] underline disabled:opacity-60">{reviewKeys.has(reviewKey(problem)) ? 'In review' : 'Add to review'}</button>
              <button type="button" onClick={() => onLog(problem)} aria-label={'Log mistake for ' + problem.contestId + problem.index}
                className="min-h-11 rounded-lg px-2 text-sm text-[rgb(var(--primary))] underline">Log mistake</button>
            </div>
          </li>
        ))}
      </ul>}
      {pages > 1 && <nav aria-label="Problem bank pages" className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" size="sm" disabled={currentPage === 0} onClick={() => changePage(currentPage - 1)}>Previous page</Button>
        <span className="text-sm text-[rgb(var(--muted-foreground))]">Page {currentPage + 1} of {pages}</span>
        <Button type="button" variant="outline" size="sm" disabled={currentPage >= pages - 1} onClick={() => changePage(currentPage + 1)}>Next page</Button>
      </nav>}
    </section>
  );
}
