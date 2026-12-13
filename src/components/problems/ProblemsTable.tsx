import { ArrowUpDown } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Progress } from '@/components/ui/Progress';
import { cn } from '@/lib/utils';
import { requestSolveNavigation, solvePath } from '@/lib/navigation';
import { getRatingColor, getVerdictColor, getVerdictColorAlpha } from '@/lib/palette';
import type { ProblemRow, ProblemSortKey } from './types';

export interface ProblemsTableProps {
  readonly rows: readonly ProblemRow[];
  readonly onSort: (key: ProblemSortKey) => void;
}

function acRateVariant(acRate: number): 'success' | 'warning' | 'danger' {
  if (acRate === 100) return 'success';
  if (acRate > 0) return 'warning';
  return 'danger';
}

function openSolver(event: React.MouseEvent<HTMLAnchorElement>, contestId: number | undefined, index: string) {
  if (contestId === undefined || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  requestSolveNavigation(contestId, index);
}

export function ProblemsTable({ rows, onSort }: ProblemsTableProps) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable problem table">
      <table className="w-full text-sm">
        <caption className="pb-3 text-left text-xs text-[rgb(var(--muted-foreground))] lg:sr-only">Scroll sideways to see all columns.</caption>
        <thead>
          <tr className="border-b border-[rgb(var(--card-border))] text-[rgb(var(--muted-foreground))]">
            <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => onSort('name')}>
              Problem <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
            </th>
            <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => onSort('rating')}>
              Rating <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
            </th>
            <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => onSort('submissions')}>
              Attempts <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
            </th>
            <th className="text-left pb-3 pr-4 font-medium cursor-pointer hover:text-[rgb(var(--foreground))]" onClick={() => onSort('acRate')}>
              AC Rate <ArrowUpDown className="w-4 h-4 inline ml-1" aria-hidden="true" />
            </th>
            <th className="text-left pb-3 pr-4 font-medium">Tags</th>
            <th className="text-left pb-3 pr-4 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 100).map(({ problem, total, acRate, latestVerdict }) => (
            <tr
              key={`${problem.contestId}-${problem.index}`}
              className="border-b border-[rgb(var(--card-border))]/50 hover:bg-[rgb(var(--muted))]/30 transition-colors"
            >
              <td className="py-3 pr-4">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-primary-400 text-sm">
                    {problem.contestId}
                    {problem.index}
                  </span>
                  <a
                    href={problem.contestId === undefined ? 'https://codeforces.com/problemset' : solvePath(problem.contestId, problem.index)}
                    onClick={(event) => openSolver(event, problem.contestId, problem.index)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[rgb(var(--foreground))] hover:text-primary-400 transition-colors truncate max-w-[300px] block"
                  >
                    {problem.name}
                  </a>
                </div>
              </td>
              <td className="py-3 pr-4">
                {problem.rating ? (
                  <Badge
                    variant="outline"
                    className="font-mono"
                    style={{ borderColor: getRatingColor(problem.rating), color: getRatingColor(problem.rating) }}
                  >
                    {problem.rating}
                  </Badge>
                ) : (
                  <span className="text-[rgb(var(--muted-foreground))]">-</span>
                )}
              </td>
              <td className="py-3 pr-4 font-mono tabular-nums text-[rgb(var(--muted-foreground))]">{total}</td>
              <td className="py-3 pr-4">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'font-mono tabular-nums',
                      acRate === 100 ? 'text-success' : acRate > 0 ? 'text-warning' : 'text-destructive'
                    )}
                  >
                    {acRate.toFixed(1)}%
                  </span>
                  <div className="w-24">
                    <Progress
                      value={acRate}
                      max={100}
                      size="sm"
                      variant={acRateVariant(acRate)}
                      ariaLabel={`AC rate ${acRate.toFixed(1)}%`}
                    />
                  </div>
                </div>
              </td>
              <td className="py-3 pr-4">
                <div className="flex flex-wrap gap-1">
                  {problem.tags.slice(0, 3).map((tag: string) => (
                    <Badge key={tag} variant="outline" size="sm" className="text-xs">
                      {tag}
                    </Badge>
                  ))}
                  {problem.tags.length > 3 && (
                    <Badge variant="outline" size="sm" className="text-xs text-[rgb(var(--muted-foreground))]">
                      +{problem.tags.length - 3}
                    </Badge>
                  )}
                </div>
              </td>
              <td className="py-3 pr-4">
                <Badge
                  variant={
                    latestVerdict === 'OK'
                      ? 'success'
                      : latestVerdict === 'WRONG_ANSWER'
                        ? 'danger'
                        : latestVerdict.includes('LIMIT')
                          ? 'warning'
                          : 'outline'
                  }
                  size="sm"
                  className="font-mono"
                  style={{
                    backgroundColor: getVerdictColorAlpha(latestVerdict, 0.12),
                    borderColor: getVerdictColorAlpha(latestVerdict, 0.25),
                    color: getVerdictColor(latestVerdict),
                  }}
                >
                  {latestVerdict.replace(/_/g, ' ')}
                </Badge>
              </td>
            </tr>
          ))}
          {rows.length > 100 && (
            <tr>
              <td colSpan={6} className="py-4 text-center text-[rgb(var(--muted-foreground))]">
                Showing 100 of {rows.length} problems. Refine your search to see more.
              </td>
            </tr>
          )}
          {rows.length === 0 && (
            <tr>
              <td colSpan={6} className="py-12 text-center text-[rgb(var(--muted-foreground))]">
                No problems match your filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
