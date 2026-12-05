import { useState } from 'react';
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
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent">
              Problems
            </h1>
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

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => requestNavigation(SOLVING_PAGE)}
          >
            Solving analytics
          </Button>
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            Solve rate, rating bands, tag strength and the verdict mix live on the Solving page.
          </p>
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
            <CardHeader>
              <CardTitle>Problems ({explorer.rows.length})</CardTitle>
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
