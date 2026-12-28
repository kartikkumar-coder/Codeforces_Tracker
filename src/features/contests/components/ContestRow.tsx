import { motion } from 'framer-motion';
import { useMotionPolicy } from '@/shared/hooks/useMotionPolicy';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/components/ui/Badge';
import { RankBadge } from '@/shared/components/RankBadge';
import { ExternalLink, Flag, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatDate, formatRating } from '@/shared/types';
import type { CFRatingChange, CFContest } from '@/shared/types';
import type { ContestDelta } from '@/shared/lib/ratingDeltas';

interface ContestRowProps {
  contest: CFRatingChange;
  contests: CFContest[];
  rowIndex: number;
  delta: ContestDelta | undefined;
}

export function ContestRow({ contest, contests, rowIndex, delta }: ContestRowProps) {
  const knownChange = delta !== undefined && delta.source !== 'unknown';
  const change = knownChange ? delta.change : 0;
  const contestInfo = contests.find(c => c.id === contest.contestId);
  const { level, duration } = useMotionPolicy();
  const reducedMotion = level === 'off';
  
  const changeCount = `${change > 0 ? '+' : ''}${change.toLocaleString()}`;
  
  return (
    <motion.tr
      key={contest.contestId}
      initial={reducedMotion ? { opacity: 1 } : { opacity: 0.8 }}
      animate={{ opacity: 1 }}
      transition={{ delay: reducedMotion ? 0 : Math.min(rowIndex, 4) * 0.015, duration: duration('quick') / 1000 }}
      className="border-b border-[rgb(var(--card-border))]/50 hover:bg-[rgb(var(--muted))]/30 transition-colors"
      style={{ position: 'relative' }}
    >
      <td className="py-3 pr-4 relative z-10">
        <motion.div
          className="absolute left-0 top-0 bottom-0 w-1 rounded-l-lg"
          style={{
            backgroundColor:
              change > 0
                ? 'rgb(var(--success))'
                : change < 0
                  ? 'rgb(var(--destructive))'
                  : 'rgb(var(--muted-foreground))',
            opacity: 0
          }}
          initial={reducedMotion ? false : { scaleY: 0, opacity: 0 }}
          whileHover={reducedMotion ? undefined : { scaleY: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          aria-hidden="true"
        />
        <div className="flex items-center gap-3 pl-4">
          <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center font-mono text-xs font-bold', 
            change > 0 ? 'bg-success/10 text-[rgb(var(--success-text))]' :
            change < 0 ? 'bg-destructive/10 text-[rgb(var(--destructive-text))]' : 'bg-[rgb(var(--muted))] text-[rgb(var(--muted-foreground))]'
          )}>
            {knownChange ? `${change > 0 ? '+' : change < 0 ? '' : '='}${change}` : '—'}
          </div>
          <div>
            <a 
              href={`https://codeforces.com/contest/${contest.contestId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[rgb(var(--foreground))] hover:text-primary-400 transition-colors truncate max-w-[300px] block"
            >
              {contest.contestName}
            </a>
            {contestInfo && (
              <p className="text-xs text-[rgb(var(--muted-foreground))]">
                {contestInfo.type} • {contestInfo.phase.replace(/_/g, ' ')}
              </p>
            )}
          </div>
        </div>
      </td>
      <td className="py-3 pr-4 text-[rgb(var(--muted-foreground))] font-mono whitespace-nowrap">
        {formatDate(contest.ratingUpdateTimeSeconds)}
      </td>
      <td className="py-3 pr-4 text-center">
        <Badge variant="outline" className="font-mono">
          #{(contest.rank ?? 0).toLocaleString()}
        </Badge>
      </td>
      <td className="py-3 pr-4 text-center font-mono text-[rgb(var(--muted-foreground))]">
        {knownChange ? formatRating(contest.newRating - change) : '—'}
      </td>
      <td className="py-3 pr-4 text-center font-mono font-bold text-[rgb(var(--foreground))]">
        <RankBadge rating={contest.newRating} size="sm" showIcon={false} />
      </td>
      <td className="py-3 pr-4 text-center">
        <div className={cn('font-mono font-medium inline-flex items-center gap-1 px-2 py-1 rounded-full', 
          change > 0 ? 'text-[rgb(var(--success-text))] bg-success/10' :
          change < 0 ? 'text-[rgb(var(--destructive-text))] bg-destructive/10' : 'text-[rgb(var(--muted-foreground))] bg-[rgb(var(--muted))]'
        )}>
          {change > 0 && <TrendingUp className="w-3 h-3" />}
          {change < 0 && <TrendingDown className="w-3 h-3" />}
          {knownChange && change === 0 && <Minus className="w-3 h-3" />}
          <span>{knownChange ? changeCount : 'Unknown'}</span>
        </div>
      </td>
      <td className="py-3 pr-4">
        <div className="flex items-center gap-2">
          <a 
            href={`https://codeforces.com/contest/${contest.contestId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-lg bg-[rgb(var(--secondary))] hover:bg-[rgb(var(--muted))] text-[rgb(var(--muted-foreground))] hover:text-primary-400 transition-colors"
            title="View Contest"
            aria-label={`View ${contest.contestName} on Codeforces`}
          >
            <ExternalLink className="w-4 h-4" />
          </a>
          <a 
            href={`https://codeforces.com/contest/${contest.contestId}/standings`}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-lg bg-[rgb(var(--secondary))] hover:bg-[rgb(var(--muted))] text-[rgb(var(--muted-foreground))] hover:text-primary-400 transition-colors"
            title="Standings"
            aria-label={`View standings for ${contest.contestName}`}
          >
            <Flag className="w-4 h-4" />
          </a>
        </div>
      </td>
    </motion.tr>
  );
}
