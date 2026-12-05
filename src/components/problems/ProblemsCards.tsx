import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { getRatingColor, getVerdictColor, getVerdictColorAlpha } from '@/lib/palette';
import type { ProblemRow } from './types';

export interface ProblemsCardsProps {
  readonly rows: readonly ProblemRow[];
}

export function ProblemsCards({ rows }: ProblemsCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.slice(0, 50).map(({ problem, total, acRate, latestVerdict }) => (
        <div
          key={`${problem.contestId}-${problem.index}`}
          className="glass p-4 rounded-xl hover:border-primary-500/30 transition-all"
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <span className="font-mono text-primary-400 text-sm flex-shrink-0">
              {problem.contestId}
              {problem.index}
            </span>
            <Badge
              variant={latestVerdict === 'OK' ? 'success' : 'outline'}
              size="sm"
              style={{
                backgroundColor: getVerdictColorAlpha(latestVerdict, 0.12),
                color: getVerdictColor(latestVerdict),
              }}
            >
              {latestVerdict === 'OK' ? 'Solved' : 'Attempted'}
            </Badge>
          </div>
          <a
            href={`https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[rgb(var(--foreground))] hover:text-primary-400 transition-colors line-clamp-2 mb-3 block"
          >
            {problem.name}
          </a>
          <div className="flex items-center gap-3 text-xs text-[rgb(var(--muted-foreground))]">
            {problem.rating && (
              <Badge
                variant="outline"
                className="font-mono"
                style={{ borderColor: getRatingColor(problem.rating), color: getRatingColor(problem.rating) }}
              >
                {problem.rating}
              </Badge>
            )}
            <span>{total} attempts</span>
            <span
              className={cn(
                'font-mono tabular-nums',
                acRate === 100 ? 'text-success' : acRate > 0 ? 'text-warning' : 'text-destructive'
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
    </div>
  );
}
