import type { PracticeTopic } from '@/features/practice/model/curriculum';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getTopicMastery, getTopicProblemBank, type PracticeRecord, type TopicBankProblem } from '@/features/practice/model/learning';
import { masteryBand, type MasteryLevel } from '@/features/practice/model/mastery';
import type { CFProblem, CFSubmission } from '@/shared/types';

export interface DiscoveryProblem extends TopicBankProblem {
  reason: string;
  distance: number;
  group: string;
}

export interface DiscoveryInput {
  topic: PracticeTopic;
  level: MasteryLevel;
  target: number;
  problems: readonly CFProblem[];
  submissions: readonly CFSubmission[];
  queued: readonly Pick<CFProblem, 'contestId' | 'index'>[];
  records: readonly PracticeRecord[];
}

/** Rank the full rated topic pool within the selected level. Interleave secondary
 * tags within a difficulty band so similar problems do not dominate the first page. */
export function getProblemDiscovery({ topic, level, target, problems, submissions, queued, records }: DiscoveryInput): DiscoveryProblem[] {
  const missingPrerequisites = topic.prerequisites.filter(id => {
    const prerequisite = PRACTICE_TOPICS.find(item => item.id === id);
    return !prerequisite || getTopicMastery(prerequisite, submissions, records).completedLevels < 1;
  });
  const candidates = getTopicProblemBank(topic, target, problems, submissions, queued, records)
    .filter(({ problem }) => masteryBand(topic, problem.rating) === level)
    .map(({ problem, status }): DiscoveryProblem => {
      const distance = Math.abs(problem.rating - target);
      const secondary = [...new Set(problem.tags ?? [])].filter(tag => !topic.tags.includes(tag)).sort();
      const group = secondary[0] ?? 'Core topic';
      const prior = status === 'saved' ? 'Already in your queue' : status === 'attempted' ? 'Previously attempted' :
        status === 'solved' ? 'Accepted on Codeforces' : status === 'practiced' ? 'Marked practiced' :
          status === 'practiced-elsewhere' ? 'Practiced in another topic' : 'No observed attempt';
      const fit = distance === 0 ? 'at your target rating' : `${distance} points ${problem.rating < target ? 'below' : 'above'} your target`;
      return { problem, status, distance, group, reason: `${topic.title} · ${fit} · ${prior}${missingPrerequisites.length ? ' · Prerequisite progress incomplete' : ''}` };
    });
  const priority = (p: DiscoveryProblem) => p.status === 'saved' ? 0 : p.status === 'unmarked' ? 1 :
    p.status === 'attempted' || p.status === 'practiced-elsewhere' ? 2 : 3;
  const compare = (a: DiscoveryProblem, b: DiscoveryProblem) =>
    Math.floor(a.distance / 100) - Math.floor(b.distance / 100) || priority(a) - priority(b)
    || (missingPrerequisites.length ? a.problem.rating - b.problem.rating : 0)
    || a.distance - b.distance || a.problem.rating - b.problem.rating
    || a.problem.contestId - b.problem.contestId || a.problem.index.localeCompare(b.problem.index, 'en', { numeric: true });
  candidates.sort(compare);
  // Group only equally close difficulty bands and equal progress priorities.
  // This keeps variety from pushing a much harder problem ahead of a warm-up.
  const result: DiscoveryProblem[] = [];
  let start = 0;
  while (start < candidates.length) {
    const band = Math.floor(candidates[start].distance / 100);
    const rank = priority(candidates[start]);
    const groups = new Map<string, DiscoveryProblem[]>();
    let end = start;
    while (end < candidates.length && Math.floor(candidates[end].distance / 100) === band && priority(candidates[end]) === rank) {
      const item = candidates[end++];
      const group = groups.get(item.group) ?? [];
      group.push(item);
      groups.set(item.group, group);
    }
    const queues = [...groups.values()];
    for (let i = 0; queues.length; i++) {
      for (let j = queues.length - 1; j >= 0; j--) {
        if (i >= queues[j].length) queues.splice(j, 1);
      }
      for (const queue of queues) result.push(queue[i]);
    }
    start = end;
  }
  return result;
}
