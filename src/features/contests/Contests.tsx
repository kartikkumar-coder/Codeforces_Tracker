import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { ContestsShortcuts } from '@/features/contests/components/ContestsShortcuts';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { SkeletonChart, SkeletonStatCard, SkeletonTable } from '@/shared/components/ui/Skeleton';
import { RatingChart } from '@/shared/components/charts';
import { ContestStatCards } from '@/features/contests/components/ContestStatCards';
import { ContestRow } from '@/features/contests/components/ContestRow';
import { ContestHistoryCards } from '@/features/contests/components/ContestHistoryCards';
import { useCompactLayout } from '@/shared/hooks/useCompactLayout';
import { ratingHistoryToPoints } from '@/shared/components/charts/ratingChartModel';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import { contestSeries, type ContestSeries } from '@/features/contests/contestSeries';
import type { CFContest, CFRatingChange } from '@/shared/types';

interface ContestsProps {
  ratingHistory: CFRatingChange[] | null;
  contests: CFContest[] | null;
}

const ITEMS_PER_PAGE = 15;

function SortHeader({ label, column, sort, onSort }: {
  label: string;
  column: keyof CFRatingChange;
  sort: { key: keyof CFRatingChange; direction: 'asc' | 'desc' };
  onSort: (key: keyof CFRatingChange) => void;
}) {
  const active = sort.key === column;
  const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
  return <th scope="col" aria-sort={active ? sort.direction === 'asc' ? 'ascending' : 'descending' : undefined}
    className="text-left pb-3 pr-4 font-medium">
    <button type="button" onClick={() => onSort(column)}
      className="inline-flex min-h-11 items-center gap-1 rounded-sm text-left hover:text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
      {label}<Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  </th>;
}

export function Contests({ ratingHistory, contests }: ContestsProps) {
  const compact = useCompactLayout();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhase, setSelectedPhase] = useState<string>('all');
  const [sortConfig, setSortConfig] = useState<{
    key: keyof CFRatingChange;
    direction: 'asc' | 'desc';
  }>({ key: 'ratingUpdateTimeSeconds', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const deltas = useMemo(() => new Map(computeContestDeltas(ratingHistory ?? []).map(delta => [delta.contestId, delta])), [ratingHistory]);

  const filteredHistory = useMemo(() => {
    if (!ratingHistory) return [];
    let history = [...ratingHistory];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      history = history.filter(
        (entry) =>
          entry.contestName.toLowerCase().includes(query) ||
          entry.contestId.toString().includes(query)
      );
    }

    if (selectedPhase !== 'all') {
      history = history.filter(entry => contestSeries(entry.contestName).has(selectedPhase as ContestSeries));
    }

    history.sort((a, b) => {
      const aValue = a[sortConfig.key];
      const bValue = b[sortConfig.key];
      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return history;
  }, [ratingHistory, searchQuery, selectedPhase, sortConfig]);

  const totalPages = Math.ceil(filteredHistory.length / ITEMS_PER_PAGE);
  const paginatedHistory = filteredHistory.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleSort = (key: keyof CFRatingChange) => {
    setCurrentPage(1);
    setSortConfig((previous) => ({
      key,
      direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  if (!ratingHistory) {
    return (
      <div className="space-y-6 animate-in stagger-1">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[...Array(5)].map((_, index) => (
            <SkeletonStatCard key={index} />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonChart className="lg:col-span-3" height={350} />
        </div>
        <SkeletonTable rows={5} cols={7} />
      </div>
    );
  }

  if (ratingHistory.length === 0) {
    return (
      <div className="space-y-6 animate-in stagger-1">
        <Card padding="lg">
          <CardContent>
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Calendar className="w-10 h-10 text-[rgb(var(--muted-foreground))] opacity-50" aria-hidden="true" />
              <p className="text-sm text-[rgb(var(--muted-foreground))]">This handle has no rated contests yet, so there is no rating history to chart.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6 animate-in stagger-1">
        <details open={!compact}>
          <summary className="cursor-pointer rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-3 font-semibold lg:hidden">
            Contest statistics
          </summary>
          <div className="mt-4 lg:mt-0">
            <ContestStatCards ratingHistory={ratingHistory} />
          </div>

          <div className="mt-4 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-3" padding="lg">
              <CardHeader>
                <CardTitle>Rating Progress</CardTitle>
              </CardHeader>
              <CardContent>
                <RatingChart
                  data={ratingHistoryToPoints(ratingHistory)}
                  height={300}
                />
              </CardContent>
            </Card>
          </div>
        </details>

        <Card padding="lg">
          <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <CardTitle>Contest History</CardTitle>
            <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <input
                type="text"
                value={searchQuery}
                onChange={event => { setSearchQuery(event.target.value); setCurrentPage(1); }}
                placeholder="Search contests..."
                aria-label="Search contests"
                className="input-field col-span-2 min-w-0 sm:w-auto"
              />
              <select
                value={selectedPhase}
                onChange={event => { setSelectedPhase(event.target.value); setCurrentPage(1); }}
                aria-label="Filter by division or series"
                className="input-field min-w-0 sm:w-auto"
              >
                <option value="all">All Types</option>
                <option value="div1">Div. 1</option>
                <option value="div2">Div. 2</option>
                <option value="div3">Div. 3</option>
                <option value="div4">Div. 4</option>
                <option value="educational">Educational</option>
                <option value="global">Global</option>
              </select>
              {compact && (
                <select
                  aria-label="Sort contests"
                  className="input-field min-w-0 sm:w-auto"
                  value={sortConfig.key + ':' + sortConfig.direction}
                  onChange={event => {
                    const [key, direction] = event.target.value.split(':');
                    setSortConfig({ key: key as keyof CFRatingChange, direction: direction === 'asc' ? 'asc' : 'desc' });
                    setCurrentPage(1);
                  }}
                >
                  <option value="ratingUpdateTimeSeconds:desc">Newest first</option>
                  <option value="ratingUpdateTimeSeconds:asc">Oldest first</option>
                  <option value="contestName:asc">Name A–Z</option>
                  <option value="contestName:desc">Name Z–A</option>
                  <option value="rank:asc">Best rank</option>
                  <option value="rank:desc">Lowest rank</option>
                  <option value="oldRating:asc">Old rating ↑</option>
                  <option value="oldRating:desc">Old rating ↓</option>
                  <option value="newRating:asc">New rating ↑</option>
                  <option value="newRating:desc">New rating ↓</option>
                </select>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {compact ? <ContestHistoryCards contests={paginatedHistory} deltas={deltas} /> : (
              <div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Scrollable contest table">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[rgb(var(--card-border))] text-[rgb(var(--muted-foreground))]">
                      {([['Contest', 'contestName'], ['Date', 'ratingUpdateTimeSeconds'], ['Rank', 'rank'],
                        ['Old Rating', 'oldRating'], ['New Rating', 'newRating']] as const).map(([label, column]) =>
                        <SortHeader key={column} label={label} column={column} sort={sortConfig} onSort={handleSort} />)}
                      <th className="text-left pb-3 pr-4 font-medium">Change</th>
                      <th className="text-left pb-3 pr-4 font-medium">Links</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedHistory.map((contest, index) => (
                      <ContestRow
                        key={contest.contestId}
                        contest={contest}
                        delta={deltas.get(contest.contestId)}
                        contests={contests ?? []}
                        rowIndex={index}
                      />
                    ))}
                    {paginatedHistory.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-[rgb(var(--muted-foreground))]">
                          No contests match your filters.
                        </td>
                      </tr>
                  )}
                </tbody>
              </table>
            </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                Page {currentPage} of {Math.max(totalPages, 1)} • {filteredHistory.length} contests
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                  disabled={currentPage === 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </Button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, index) => {
                  let pageNumber: number;
                  if (totalPages <= 5) {
                    pageNumber = index + 1;
                  } else if (currentPage <= 3) {
                    pageNumber = index + 1;
                  } else if (currentPage >= totalPages - 2) {
                    pageNumber = totalPages - 4 + index;
                  } else {
                    pageNumber = currentPage - 2 + index;
                  }
                  return (
                    <Button
                      key={pageNumber}
                      variant={currentPage === pageNumber ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setCurrentPage(pageNumber)}
                      aria-label={`Page ${pageNumber}`}
                      className="w-10 h-10"
                    >
                      {pageNumber}
                    </Button>
                  );
                })}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                  disabled={currentPage >= totalPages}
                  aria-label="Next page"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      <ContestsShortcuts />
    </>
  );
}
