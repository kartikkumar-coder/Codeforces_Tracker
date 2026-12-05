import { useMemo, useState } from 'react';
import { ArrowUpDown, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { ContestsShortcuts } from '@/components/ContestsShortcuts';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { SkeletonChart, SkeletonStatCard, SkeletonTable } from '@/components/ui/Skeleton';
import { RatingChart } from '@/components/charts';
import { ContestStatCards } from '@/components/contests/ContestStatCards';
import { ContestRow } from '@/components/ContestRow';
import type { CFContest, CFRatingChange } from '@/types';

interface ContestsProps {
  ratingHistory: CFRatingChange[] | null;
  contests: CFContest[] | null;
}

const ITEMS_PER_PAGE = 15;

export function Contests({ ratingHistory, contests }: ContestsProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhase, setSelectedPhase] = useState<string>('all');
  const [sortConfig, setSortConfig] = useState<{
    key: keyof CFRatingChange;
    direction: 'asc' | 'desc';
  }>({ key: 'ratingUpdateTimeSeconds', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);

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

    if (selectedPhase !== 'all' && contests) {
      const contestTypeMap = new Map(contests.map((contest) => [contest.id, contest.type]));
      history = history.filter((entry) => contestTypeMap.get(entry.contestId) === selectedPhase);
    }

    history.sort((a, b) => {
      const aValue = a[sortConfig.key];
      const bValue = b[sortConfig.key];
      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return history;
  }, [ratingHistory, contests, searchQuery, selectedPhase, sortConfig]);

  const totalPages = Math.ceil(filteredHistory.length / ITEMS_PER_PAGE);
  const paginatedHistory = filteredHistory.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleSort = (key: keyof CFRatingChange) => {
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
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent">
            Contests
          </h1>
          <p className="text-[rgb(var(--muted-foreground))] mt-1">No rated contests yet</p>
        </div>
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
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent">
            Contests
          </h1>
          <p className="text-[rgb(var(--muted-foreground))] mt-1">
            {ratingHistory.length} rated contests participated
          </p>
        </div>

        <ContestStatCards ratingHistory={ratingHistory} />

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-3" padding="lg">
            <CardHeader>
              <CardTitle>Rating Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <RatingChart
                data={ratingHistory.map((entry, index) => ({
                  label: entry.contestName,
                  rating: entry.newRating,
                  change: index > 0 ? entry.newRating - ratingHistory[index - 1].newRating : 0,
                  date: entry.ratingUpdateTimeSeconds,
                }))}
                height={300}
              />
            </CardContent>
          </Card>
        </div>

        <Card padding="lg">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Contest History</CardTitle>
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search contests..."
                aria-label="Search contests"
                className="input-field w-auto min-w-[200px]"
              />
              <select
                value={selectedPhase}
                onChange={(event) => setSelectedPhase(event.target.value)}
                aria-label="Filter by contest type"
                className="input-field w-auto min-w-[150px]"
              >
                <option value="all">All Types</option>
                <option value="1">Div. 1</option>
                <option value="2">Div. 2</option>
                <option value="3">Div. 3</option>
                <option value="4">Div. 4</option>
                <option value="5">Edu</option>
                <option value="6">Global</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[rgb(var(--card-border))] text-[rgb(var(--muted-foreground))]">
                    <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => handleSort('contestName')}>
                      Contest <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
                    </th>
                    <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => handleSort('ratingUpdateTimeSeconds')}>
                      Date <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
                    </th>
                    <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => handleSort('rank')}>
                      Rank <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
                    </th>
                    <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => handleSort('oldRating')}>
                      Old Rating <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
                    </th>
                    <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => handleSort('newRating')}>
                      New Rating <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
                    </th>
                    <th className="text-left pb-3 pr-4 font-medium">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedHistory.map((contest, index) => (
                    <ContestRow
                      key={contest.contestId}
                      contest={contest}
                      contests={contests ?? []}
                      rowIndex={index}
                    />
                  ))}
                  {paginatedHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[rgb(var(--muted-foreground))]">
                        No contests match your filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 mt-6">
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
                  disabled={currentPage === totalPages}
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
