import { ArrowUpRight } from 'lucide-react';
import { DeltaChip } from '@/shared/components/stats/DeltaChip';
import { formatDate, type CFRatingChange } from '@/shared/types';
import type { ContestDelta } from '@/shared/lib/ratingDeltas';

export function ContestHistoryCards({ contests, deltas }: { contests: readonly CFRatingChange[]; deltas: ReadonlyMap<number, ContestDelta> }) {
  if (contests.length === 0) {
    return <p className="py-6 text-center text-sm text-[rgb(var(--muted-foreground))]">No contests match your filters.</p>;
  }

  return (
    <ul className="space-y-2" aria-label="Contest history">
      {contests.map(contest => {
        const url = 'https://codeforces.com/contest/' + contest.contestId;
        const result = deltas.get(contest.contestId);
        const delta = result && result.source !== 'unknown' ? result.change : null;
        return (
          <li key={contest.contestId} className="min-w-0 rounded-xl border border-[rgb(var(--card-border))] p-3">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center justify-between gap-2 rounded font-medium text-[rgb(var(--foreground))] hover:underline"
            >
              <span className="min-w-0 wrap-anywhere">{contest.contestName}</span>
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[rgb(var(--muted-foreground))]">
              <span>{formatDate(contest.ratingUpdateTimeSeconds)}</span>
              <span>Rank #{contest.rank.toLocaleString()}</span>
            </p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-mono tabular-nums">{delta === null ? '—' : contest.newRating - delta} → {contest.newRating}</span>
                {delta === null ? <span className="text-xs text-[rgb(var(--muted-foreground))]">Change unknown</span>
                  : <DeltaChip value={delta} tone={delta > 0 ? 'positive' : delta < 0 ? 'negative' : 'neutral'} />}
              </div>
              <a href={url + '/standings'} target="_blank" rel="noreferrer" aria-label={`View standings for ${contest.contestName}`}
                className="inline-flex min-h-11 items-center rounded text-sm underline underline-offset-4">
                Standings
              </a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
