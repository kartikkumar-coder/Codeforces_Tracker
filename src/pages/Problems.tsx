import { useState } from 'react';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import type { ProblemSortKey } from '@/components/problems/types';
import { Grid2X2, List, X } from 'lucide-react';
import { ProblemsShortcuts } from '@/components/ProblemsShortcuts';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { SkeletonCard, SkeletonTable, SkeletonChart } from '@/components/ui/Skeleton';
import { ProblemsFilters } from '@/components/problems/ProblemsFilters';
import { ProblemsTable } from '@/components/problems/ProblemsTable';
import { ProblemsCards } from '@/components/problems/ProblemsCards';
import { useProblemsExplorer } from '@/components/problems/useProblemsExplorer';
import type { CFProblemStats, CFSubmission } from '@/types';
import { requestNavigation } from '@/lib/navigation';
import type { Page } from '@/lib/navigation';

const SOLVING_PAGE = 'solving' as Page;

interface ProblemsProps {
  submissions: CFSubmission[] | null;
  stats: CFProblemStats | null;
}

export function Problems({ submissions, stats }: ProblemsProps) {
  const compact = useCompactLayout();
  const [preferredView, setViewMode] = useState<'table' | 'cards' | null>(null);
  const viewMode = preferredView ?? (compact ? 'cards' : 'table');
  const explorer = useProblemsExplorer(submissions, stats);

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
              {explorer.rows.length} of {explorer.totalProblems} problems • {stats.solvedCount} solved
            </p>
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
          onTagsChange={explorer.setSelectedTags}
          onToggleTagDropdown={explorer.toggleTagDropdown}
        />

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
                <ProblemsTable rows={explorer.rows} onSort={explorer.toggleSort} />
              ) : (
                <ProblemsCards rows={explorer.rows} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <ProblemsShortcuts />
    </>
  );
}
