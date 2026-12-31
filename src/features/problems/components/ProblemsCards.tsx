import { useState } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { Badge } from '@/shared/components/ui/Badge';
import { cn } from '@/shared/lib/utils';
import { requestSolveNavigation, solvePath } from '@/app/navigation';
import { getRatingColor, getVerdictColorAlpha } from '@/shared/theme/palette';
import type { ProblemRow } from '@/features/problems/components/types';

export interface ProblemsCardsProps {
  readonly rows: readonly ProblemRow[];
}

function openSolver(event: React.MouseEvent<HTMLAnchorElement>, contestId: number | undefined, index: string) {
  if (contestId === undefined || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  requestSolveNavigation(contestId, index, undefined, 'problems');
}

export function ProblemsCards({ rows }: ProblemsCardsProps) {
  const [limit, setLimit] = useState(30);
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-[rgb(var(--muted-foreground))]">No problems match your filters.</p>;
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.slice(0, limit).map(({ key, problem, total, accepted, acRate, latestVerdict }) => (
        <div
          key={key}
          className="min-w-0 rounded-xl border border-[rgb(var(--card-border))] p-3 sm:p-4 hover:border-primary-500/30 transition-all"
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <span className="font-mono text-[rgb(var(--primary-text))] text-sm flex-shrink-0">
              {problem.contestId ?? problem.problemsetName}
              {problem.index}
            </span>
            <Badge
              variant={accepted > 0 ? 'success' : 'outline'}
              size="sm"
              style={{
                backgroundColor: getVerdictColorAlpha(accepted > 0 ? 'OK' : latestVerdict, 0.12),
                color: 'rgb(var(--foreground))',
              }}
            >
              {accepted > 0 ? 'Solved' : 'Attempted'}
            </Badge>
          </div>
          <a
            href={problem.contestId === undefined ? 'https://codeforces.com/problemset' : solvePath(problem.contestId, problem.index, undefined, 'problems')}
            onClick={(event) => openSolver(event, problem.contestId, problem.index)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[rgb(var(--foreground))] hover:text-primary-400 transition-colors wrap-anywhere mb-3 block"
          >
            {problem.name}
          </a>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[rgb(var(--muted-foreground))]">
            {problem.rating && (
              <Badge
                variant="outline"
                className="font-mono"
                style={{ borderColor: getRatingColor(problem.rating), color: 'rgb(var(--foreground))' }}
              >
                {problem.rating}
              </Badge>
            )}
            <span>{total} submissions</span>
            <span>Latest {latestVerdict.replace(/_/g, ' ')}</span>
            <span
              className={cn(
                'font-mono tabular-nums',
                acRate === 100 ? 'text-[rgb(var(--success-text))]' : acRate > 0 ? 'text-[rgb(var(--warning-text))]' : 'text-[rgb(var(--destructive-text))]'
              )}
            >
              {acRate.toFixed(1)}% AC
            </span>
          </div>
          <div className="flex flex-wrap gap-1 mt-3">
            {problem.tags.slice(0, 2).map((tag: string) => (
              <Badge key={tag} variant="outline" size="sm" className="text-[10px]">
                {tag}
              </Badge>
            ))}
            {problem.tags.length > 2 && (
              <Badge variant="outline" size="sm" className="text-[10px] text-[rgb(var(--muted-foreground))]">
                +{problem.tags.length - 2}
              </Badge>
            )}
          </div>
        </div>
      ))}
      {limit < rows.length && (
        <Button variant="outline" className="justify-self-center sm:col-span-full" onClick={() => setLimit(count => count + 30)}>
          Show more problems
        </Button>
      )}
    </div>
  );
}
