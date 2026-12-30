import type { CFSubmission } from '@/shared/types';

/** Match the scheduled summary's seven-day window and known problem identities. */
export function weeklySummaryCounts(submissions: readonly CFSubmission[], now: number) {
  const recent = submissions.slice(0, 1000).filter(item => Number.isFinite(item.creationTimeSeconds)
    && item.creationTimeSeconds >= now - 7 * 86400 && item.creationTimeSeconds <= now);
  const solved = new Set<string>();
  for (const item of recent) {
    if (item.verdict !== 'OK' || !Number.isSafeInteger(item.contestId) || (item.contestId ?? 0) <= 0
      || !/^[A-Z][0-9]{0,2}$/.test(item.problem?.index ?? '')) continue;
    solved.add(`${item.contestId}/${item.problem.index}`);
  }
  return { submissions: recent.length, solved: solved.size };
}

export function weeklySummaryText(counts: ReturnType<typeof weeklySummaryCounts>): string {
  return `${counts.submissions} ${counts.submissions === 1 ? 'submission' : 'submissions'} and ${counts.solved} distinct accepted `
    + `${counts.solved === 1 ? 'problem' : 'problems'} in the last 7 days (up to 1,000 recent submissions).`;
}
