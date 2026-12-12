import { Info } from 'lucide-react';
import { SUBMISSION_FETCH_LIMIT } from '@/lib/stats';
import type { CFSubmission } from '@/types';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export function SubmissionCoverage({ submissions }: { submissions: readonly CFSubmission[] | null }) {
  let description = 'Submission history is unavailable. Submission-based statistics may be incomplete.';
  if (submissions?.length === 0) {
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
    if (submissions.length >= SUBMISSION_FETCH_LIMIT) {
      description += ' Older submissions may be missing.';
    }
  }

  return (
    <p className="mb-5 flex items-start gap-2 text-sm text-[rgb(var(--muted-foreground))]">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {description}
    </p>
  );
}
