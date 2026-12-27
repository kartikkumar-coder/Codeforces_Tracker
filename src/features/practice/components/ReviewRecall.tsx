import { useMemo } from 'react';
import { reviewFollowUp, reviewRecall } from '@/features/practice/model/reviewRecall';
import type { ReviewCard, ReviewProblem } from '@/features/practice/model/reviewScheduler';
import type { CFProblem, CFSubmission } from '@/shared/types';

export function ReviewRecall({ card, problems, submissions, renderProblem }: {
  card: ReviewCard; problems?: readonly CFProblem[]; submissions?: readonly CFSubmission[] | null;
  renderProblem: (problem: ReviewProblem) => React.ReactNode;
}) {
  const recall = reviewRecall(card);
  const followUp = useMemo(() => problems ? reviewFollowUp(card, problems, submissions ?? null) : null, [card, problems, submissions]);
  return <div className="space-y-2 text-sm">
    {recall && <details>
      <summary className="cursor-pointer font-medium text-[rgb(var(--primary))]">Recall the approach</summary>
      <p className="mt-2">{recall.prompt}</p>
      <details><summary className="cursor-pointer text-[rgb(var(--primary))]">Show hint</summary><p>{recall.hint}</p></details>
      <details><summary className="cursor-pointer text-[rgb(var(--primary))]">Show explanation</summary><p>{recall.explanation}</p></details>
    </details>}
    {followUp && <p>Related follow-up · {followUp.rating} · {renderProblem(followUp)}</p>}
    {followUp && !submissions && <p className="text-[rgb(var(--muted-foreground))]">Accepted history is unavailable. This problem may already be solved.</p>}
  </div>;
}
