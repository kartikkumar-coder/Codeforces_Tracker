import { Info } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import type { CFSubmission } from '@/shared/types';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

interface SubmissionCoverageProps {
  submissions: readonly CFSubmission[] | null;
  loading?: boolean;
  onLoadOlder?: (() => void) | undefined;
  loadingOlder?: boolean;
  olderError?: string | null;
  stale?: boolean;
  staleExpiredAt?: number | null;
  onRefreshStale?: () => void;
  refreshingStale?: boolean;
}

export function SubmissionCoverage({
  submissions,
  loading = false,
  onLoadOlder,
  loadingOlder = false,
  olderError,
  stale = false,
  staleExpiredAt = null,
  onRefreshStale,
  refreshingStale = false,
}: SubmissionCoverageProps) {
  let description = 'Submission history is unavailable. Submission-based statistics may be incomplete.';
  if (loading) {
    description = 'Loading submission history…';
  } else if (submissions?.length === 0) {
    description = 'No submissions are available for this handle.';
  } else if (submissions) {
    let oldest = Infinity;
    let newest = -Infinity;
    for (const { creationTimeSeconds } of submissions) {
      if (!Number.isFinite(creationTimeSeconds)) continue;
      oldest = Math.min(oldest, creationTimeSeconds);
      newest = Math.max(newest, creationTimeSeconds);
    }
    description = 'Showing ' + submissions.length.toLocaleString() + ' loaded submissions';
    if (Number.isFinite(oldest)) {
      const from = dateFormat.format(oldest * 1000);
      const to = dateFormat.format(newest * 1000);
      description += from === to ? ' on ' + from + ' (UTC)' : ' from ' + from + ' to ' + to + ' (UTC)';
    }
    description += '.';
    if (onLoadOlder) {
      description += ' Older submissions may be missing.';
    }
  }

  return (
    <div className="mb-5 space-y-2 text-sm text-[rgb(var(--muted-foreground))]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p role="status" className="flex items-start gap-2">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {description}{stale && ' Some profile data is cached and may be out of date.'}
          {stale && staleExpiredAt !== null && <> Oldest reported cache deadline{' '}
            <time dateTime={new Date(staleExpiredAt).toISOString()}>{new Date(staleExpiredAt).toLocaleString(undefined, { timeZoneName: 'short' })}</time>.</>}
        </p>
        {stale && onRefreshStale && <Button type="button" variant="outline" size="sm" onClick={onRefreshStale}
          disabled={refreshingStale}>{refreshingStale ? 'Refreshing profile…' : 'Retry fresh profile data'}</Button>}
        {onLoadOlder && (
          <Button type="button" variant="outline" size="sm" onClick={onLoadOlder} disabled={loadingOlder || refreshingStale}>
            {loadingOlder ? 'Loading older submissions…' : 'Load older submissions'}
          </Button>
        )}
      </div>
      {olderError && <p role="alert">Could not load older submissions. {olderError}</p>}
    </div>
  );
}
