import { useEffect, useState } from 'react';
import { PROBLEM_CARD_BATCH, readExplorerSnapshot, type ProblemStudyChoice } from '@/features/problems/components/explorerHistory';
import { RelatedProblemStudy } from '@/features/problems/components/RelatedProblemStudy';
import { useCompactLayout } from '@/shared/hooks/useCompactLayout';
import type { ProblemSortKey } from '@/features/problems/components/types';
import { Grid2X2, List, X } from 'lucide-react';
import { ProblemsShortcuts } from '@/features/problems/components/ProblemsShortcuts';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { SkeletonCard, SkeletonTable, SkeletonChart } from '@/shared/components/ui/Skeleton';
import { ProblemsFilters } from '@/features/problems/components/ProblemsFilters';
import { ProblemsTable } from '@/features/problems/components/ProblemsTable';
import { ProblemsCards } from '@/features/problems/components/ProblemsCards';
import { useProblemsExplorer } from '@/features/problems/components/useProblemsExplorer';
import type { CFProblemStats, CFSubmission } from '@/shared/types';
import { requestNavigation, requestSolveNavigation } from '@/app/navigation';
import type { Page } from '@/app/navigation';

const SOLVING_PAGE = 'solving' as Page;

interface ProblemsProps {
  submissions: CFSubmission[] | null;
  stats: CFProblemStats | null;
}

export function Problems({ submissions, stats }: ProblemsProps) {
  const [initial] = useState(() => readExplorerSnapshot(window.history.state));
  const compact = useCompactLayout();
  const [preferredView, setViewMode] = useState<'table' | 'cards' | null>(initial.preferredView ?? null);
  const viewMode = preferredView ?? (compact ? 'cards' : 'table');
  const [selectedProblemId, setSelectedProblemId] = useState(initial.selectedProblemId ?? '');
  const [studyChoice, setStudyChoice] = useState<ProblemStudyChoice | null>(initial.studyChoice ?? null);
  const explorer = useProblemsExplorer(submissions, stats, initial);
  const filterKey = JSON.stringify([explorer.state.searchQuery, explorer.state.selectedRating, explorer.state.selectedVerdict,
    explorer.state.selectedStatus, explorer.state.selectedTags, explorer.sortConfig]);
  const [resultPosition, setResultPosition] = useState(() => ({ filterKey, page: initial.tablePage ?? 0, cardLimit: initial.cardLimit ?? PROBLEM_CARD_BATCH }));
  if (resultPosition.filterKey !== filterKey) setResultPosition({ filterKey, page: 0, cardLimit: PROBLEM_CARD_BATCH });
  const tablePage = Math.min(resultPosition.filterKey === filterKey ? resultPosition.page : 0,
    Math.max(0, Math.ceil(explorer.rows.length / 100) - 1));
  const cardLimit = resultPosition.filterKey === filterKey ? resultPosition.cardLimit : PROBLEM_CARD_BATCH;
  const activeProblemId = explorer.rows.some((row) => row.key === selectedProblemId)
    ? selectedProblemId
    : (explorer.rows[0]?.key ?? '');
  const selectedProblem = explorer.rows.find((row) => row.key === activeProblemId)?.problem;
  useEffect(() => {
    if (!submissions || !stats || window.location.pathname !== '/problems') return;
    window.history.replaceState({ page: 'problems', problemExplorer: {
      searchQuery: explorer.state.searchQuery, selectedRating: explorer.state.selectedRating,
      selectedVerdict: explorer.state.selectedVerdict, selectedStatus: explorer.state.selectedStatus,
      selectedTags: explorer.state.selectedTags, sortConfig: explorer.sortConfig, preferredView,
      selectedProblemId: selectedProblemId || activeProblemId, studyChoice, tablePage, cardLimit,
    } }, '', window.location.pathname + window.location.search + window.location.hash);
  }, [submissions, stats, explorer.state, explorer.sortConfig, preferredView, selectedProblemId, activeProblemId, studyChoice, tablePage, cardLimit]);

  if (!submissions || !stats) {
    return (
      <div className="space-y-6 animate-in stagger-1">
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonCard className="lg:col-span-2" padding="lg">
            <SkeletonTable rows={10} cols={6} />
          </SkeletonCard>
          <SkeletonCard padding="lg">
            <div className="space-y-6">
              <SkeletonChart height={250} />
              <SkeletonChart height={250} />
              <SkeletonChart height={250} />
            </div>
          </SkeletonCard>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <SkeletonCard padding="lg">
            <SkeletonChart height={280} />
          </SkeletonCard>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6 animate-in stagger-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[rgb(var(--muted-foreground))] mt-1">
              {explorer.rows.length} of {explorer.totalProblems} loaded problems • {stats.solvedCount} solved
            </p>
            {explorer.unidentifiedSubmissions > 0 && <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">
              {explorer.unidentifiedSubmissions} submissions have no identifiable problem and are excluded from problem counts.
            </p>}
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                className={viewMode === 'table' ? 'bg-primary-500/10 border-primary-500/30' : ''}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewMode('cards')}
                aria-label="Card view"
                aria-pressed={viewMode === 'cards'}
                className={viewMode === 'cards' ? 'bg-primary-500/10 border-primary-500/30' : ''}
              >
                <Grid2X2 className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
            {explorer.hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={explorer.clearFilters}
                className="text-destructive hover:text-destructive"
              >
                <X className="w-4 h-4 mr-1" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => requestNavigation(SOLVING_PAGE)}
          >
            Solving analytics
          </Button>
        </div>

        <ProblemsFilters
          state={explorer.state}
          allTags={explorer.allTags}
          onSearchChange={explorer.setSearchQuery}
          onRatingChange={explorer.setSelectedRating}
          onVerdictChange={explorer.setSelectedVerdict}
          onStatusChange={explorer.setSelectedStatus}
          onTagsChange={explorer.setSelectedTags}
          onToggleTagDropdown={explorer.toggleTagDropdown}
        />

        <Card padding="lg">
          <CardHeader>
            <CardTitle>Open a problem in the solver</CardTitle>
          </CardHeader>
          <CardContent>
            {explorer.rows.length === 0 ? (
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                {explorer.hasFilters ? 'No loaded problems match these filters. Clear the filters to see more.'
                  : 'No identifiable problems are available in the loaded history. Use Practice to choose a new problem.'}
              </p>
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                <label htmlFor="solution-problem" className="min-w-0 flex-1 text-sm font-medium text-[rgb(var(--foreground))]">
                  Problem
                  <select
                    id="solution-problem"
                    value={activeProblemId}
                    onChange={(event) => setSelectedProblemId(event.target.value)}
                    className="input-field mt-1.5 bg-[rgb(var(--background))]"
                  >
                    {explorer.rows.map((row) => (
                      <option key={row.key} value={row.key}>
                        {row.problem.contestId ?? 'Unknown contest'}{row.problem.index} - {row.problem.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="button"
                  disabled={!selectedProblem?.contestId}
                  onClick={() => {
                    if (selectedProblem?.contestId !== undefined) requestSolveNavigation(selectedProblem.contestId, selectedProblem.index, undefined, 'problems');
                  }}
                >
                  Open statement and editor
                </Button>
              </div>
            )}
            <p className="mt-3 text-xs text-[rgb(var(--muted-foreground))]">Your saved browser drafts are available in the solver for each problem and language.</p>
            {selectedProblem && <RelatedProblemStudy key={activeProblemId} problem={selectedProblem} problemId={activeProblemId}
              choice={studyChoice} onChoice={setStudyChoice} />}
          </CardContent>
        </Card>

        <div className="grid gap-6">
          <Card className="lg:col-span-1" padding="lg">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Results</CardTitle>
              {viewMode === 'cards' && (
                <div className="flex min-w-0 items-center gap-1.5">
                  <select
                    aria-label="Sort problems by"
                    className="input-field w-auto min-w-0 py-2"
                    value={explorer.sortConfig.key}
                    onChange={event => explorer.toggleSort(event.target.value as ProblemSortKey)}
                  >
                    <option value="name">Name</option>
                    <option value="rating">Rating</option>
                    <option value="submissions">Attempts</option>
                    <option value="acRate">AC rate</option>
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 px-3"
                    aria-label={explorer.sortConfig.direction === 'asc' ? 'Sort problems descending' : 'Sort problems ascending'}
                    onClick={() => explorer.toggleSort(explorer.sortConfig.key)}
                  >
                    {explorer.sortConfig.direction === 'asc' ? '↑' : '↓'}
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {viewMode === 'table' ? (
                <ProblemsTable rows={explorer.rows} onSort={explorer.toggleSort} sortConfig={explorer.sortConfig}
                  page={tablePage} onPageChange={page => setResultPosition(position => ({ ...position, filterKey, page }))} />
              ) : (
                <ProblemsCards rows={explorer.rows} limit={cardLimit}
                  onShowMore={() => setResultPosition(position => ({ ...position, filterKey, cardLimit: position.cardLimit + PROBLEM_CARD_BATCH }))} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <ProblemsShortcuts />
    </>
  );
}
