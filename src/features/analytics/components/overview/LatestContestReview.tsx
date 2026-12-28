import { useMemo } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { DeltaChip } from '@/shared/components/stats/DeltaChip';
import { computeContestDeltas } from '@/shared/lib/ratingDeltas';
import { SUBMISSION_FETCH_LIMIT } from '@/shared/api/limits';
import type { CFContest, CFRatingChange, CFSubmission } from '@/shared/types';

interface AttemptedProblem {
  index: string;
  name: string;
  solvedDuring: boolean;
}

export interface PracticeProblem {
  contestId: number;
  index: string;
  name: string;
}

interface LatestContestReviewProps {
  ratingHistory: readonly CFRatingChange[];
  contests: readonly CFContest[];
  submissions: readonly CFSubmission[] | null;
  practice?: { save: (problem: PracticeProblem) => void; isSaved: (problem: PracticeProblem) => boolean };
  onSignInToPractice?: () => void;
}

function getContestAttempts(submissions: readonly CFSubmission[] | null, contest: CFContest | undefined) {
  if (!submissions || !contest) return null;

  const start = contest.startTimeSeconds;
  const duration = contest.durationSeconds;
  if (!Number.isFinite(start) || start <= 0 || !Number.isFinite(duration) || duration <= 0) return null;

  const end = start + duration;
  const attempts = new Map<string, AttemptedProblem>();
  const acceptedAfter = new Set<string>();
  let coversStart = submissions.length < SUBMISSION_FETCH_LIMIT;

  for (const submission of submissions) {
    const timestamp = submission.creationTimeSeconds;
    if (!Number.isFinite(timestamp)) continue;
    if (timestamp <= start) coversStart = true;
    if ((submission.contestId ?? submission.problem.contestId) !== contest.id || timestamp < start) continue;

    const { index, name } = submission.problem;
    if (!index || !name) continue;
    const accepted = submission.verdict === 'OK';

    if (timestamp < end) {
      const attempt = attempts.get(index);
      if (attempt) {
        attempt.solvedDuring ||= accepted;
      } else {
        attempts.set(index, { index, name, solvedDuring: accepted });
      }
    } else if (accepted) {
      acceptedAfter.add(index);
    }
  }

  const problems = [...attempts.values()].sort((a, b) =>
    Number(a.solvedDuring) - Number(b.solvedDuring)
    || Number(acceptedAfter.has(a.index)) - Number(acceptedAfter.has(b.index))
    || a.index.localeCompare(b.index, undefined, { numeric: true })
  );

  return { problems, acceptedAfter, coversStart };
}

export function LatestContestReview({ ratingHistory, contests, submissions, practice, onSignInToPractice }: LatestContestReviewProps) {
  const latest = ratingHistory.reduce<CFRatingChange | undefined>(
    (newest, entry) => !newest || entry.ratingUpdateTimeSeconds >= newest.ratingUpdateTimeSeconds ? entry : newest,
    undefined
  );
  const contest = contests.find(entry => entry.id === latest?.contestId);
  const attempts = useMemo(() => getContestAttempts(submissions, contest), [submissions, contest]);

  if (!latest) return null;

  const delta = computeContestDeltas(ratingHistory).find(entry => entry.contestId === latest.contestId);
  const change = delta?.change ?? 0;
  const hasRatingChange = delta !== undefined && delta.source !== 'unknown';

  return (
    <details className="group mb-6 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl p-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-semibold text-[rgb(var(--foreground))]">Review latest contest</span>
          <span className="mt-1 block text-sm text-[rgb(var(--muted-foreground))]">{latest.contestName}</span>
        </span>
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-[rgb(var(--muted-foreground))] group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-[rgb(var(--card-border))] p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[rgb(var(--foreground))]">
          <span>Rank #{latest.rank.toLocaleString()}</span>
          <span>{latest.newRating.toLocaleString()} rating</span>
          {hasRatingChange && (
            <DeltaChip value={change} tone={change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral'} suffix="rating" />
          )}
          {!hasRatingChange && <span className="text-sm text-[rgb(var(--muted-foreground))]">Rating change unknown</span>}
        </div>

        {attempts ? (
          <div>
            {!attempts.coversStart && (
              <p className="mb-3 text-sm text-[rgb(var(--muted-foreground))]">
                The loaded submissions may miss part of this round.
              </p>
            )}
            {attempts.problems.length === 0 ? (
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                No attempts during the round were found in the loaded submissions.
              </p>
            ) : (
              <ul className="divide-y divide-[rgb(var(--card-border))]">
                {attempts.problems.map(problem => {
                  const upsolved = attempts.acceptedAfter.has(problem.index);
                  const canSave = !problem.solvedDuring && !upsolved;
                  const entry = { contestId: latest.contestId, index: problem.index, name: problem.name };
                  const saved = practice?.isSaved(entry);
                  const outcome = problem.solvedDuring ? 'Solved during contest'
                    : upsolved ? 'Solved after contest' : 'No accepted submission found';
                  return (
                    <li key={problem.index} className="flex flex-wrap items-center justify-between gap-x-2 py-1">
                      <a
                        href={'https://codeforces.com/contest/' + latest.contestId + '/problem/' + encodeURIComponent(problem.index)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-w-0 basis-40 grow items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
                      >
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-medium text-[rgb(var(--foreground))]">{problem.index}. {problem.name}</span>
                          <span className="block text-xs text-[rgb(var(--muted-foreground))]">{outcome}</span>
                        </span>
                        <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-[rgb(var(--muted-foreground))]" />
                      </a>
                      {canSave && practice && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          disabled={saved}
                          aria-label={(saved ? 'Saved for practice: ' : 'Save for practice: ') + problem.name}
                          onClick={() => practice.save(entry)}
                        >
                          {saved ? 'Saved' : 'Save for practice'}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {onSignInToPractice && attempts.problems.some(problem => !problem.solvedDuring && !attempts.acceptedAfter.has(problem.index)) && (
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onSignInToPractice}>
                Sign in to save practice problems
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            The contest timing or submission history is unavailable. You can still review the round on Codeforces.
          </p>
        )}

        <a
          href={'https://codeforces.com/contest/' + latest.contestId}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-[rgb(var(--foreground))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
        >
          Open contest on Codeforces <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </div>
    </details>
  );
}
