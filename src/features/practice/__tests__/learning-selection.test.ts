import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getAvailableTopicIds, getLearningProblems, getTopicMastery, topicTarget, type LearningProblem, type PracticeRecord } from '@/features/practice/model/learning';
import type { CFProblem, CFSubmission } from '@/shared/types';

const topic = PRACTICE_TOPICS[0];
const key = (problem: Pick<CFProblem, 'contestId' | 'index'>) => `${problem.contestId}/${problem.index}`;

// The fixture contains valid programming problems for this topic. Keep the
// previous sort-based selection as an independent reference for the scan.
function referenceSelection(
  problems: CFProblem[], submissions: CFSubmission[], saved: CFProblem[],
  records: PracticeRecord[], target: number, customTarget: boolean, fullBand: boolean,
): LearningProblem[] {
  const center = topicTarget(topic, target, customTarget);
  const floor = fullBand ? topic.minimumRating : Math.max(topic.minimumRating, center - 200);
  const attempted = new Set(submissions.map(item => key(item.problem)));
  const completed = new Set([
    ...submissions.filter(item => item.verdict === 'OK').map(item => key(item.problem)),
    ...records.map(key),
  ]);
  const queued = new Set(saved.map(key));
  const candidates = new Map<string, LearningProblem['problem']>();
  for (const problem of problems) {
    if (problem.rating === undefined || problem.contestId === undefined || problem.rating < floor
      || (!fullBand && problem.rating > center + 300) || completed.has(key(problem))) continue;
    candidates.set(key(problem), { ...problem, contestId: problem.contestId, rating: problem.rating });
  }
  const steps: Array<{ step: LearningProblem['step']; rating: number; resume: boolean }> = [
    { step: 'Continue', rating: center, resume: true },
    { step: 'Warm-up', rating: Math.max(topic.minimumRating, center - 200), resume: false },
    { step: 'Core practice', rating: center, resume: false },
    { step: 'Stretch', rating: center + 200, resume: false },
  ];
  const used = new Set<string>();
  const result: LearningProblem[] = [];
  for (const { step, rating, resume } of steps) {
    const pick = [...candidates.entries()].filter(([id, problem]) => !used.has(id)
      && (!resume || queued.has(id) || attempted.has(id))
      && (step !== 'Warm-up' || problem.rating <= center)
      && (step !== 'Core practice' || Math.abs(problem.rating - center) <= 200)
      && (step !== 'Stretch' || problem.rating > center))
      .sort(([idA, a], [idB, b]) => {
        const priorityA = resume ? Number(!queued.has(idA)) : Number(attempted.has(idA) || queued.has(idA));
        const priorityB = resume ? Number(!queued.has(idB)) : Number(attempted.has(idB) || queued.has(idB));
        return priorityA - priorityB
          || Math.abs(a.rating - rating) - Math.abs(b.rating - rating)
          || (a.tags?.length ?? 0) - (b.tags?.length ?? 0)
          || a.contestId - b.contestId || a.index.localeCompare(b.index, undefined, { numeric: true });
      })[0];
    if (!pick) continue;
    const [id, problem] = pick;
    used.add(id);
    result.push({ problem, step, prior: queued.has(id) ? 'saved' : attempted.has(id) ? 'attempted' : 'new' });
  }
  return result;
}

describe('dense learning selection', () => {
  it('only marks a topic available when a fresh, valid problem exists in its next level', () => {
    const makeProblem = (contestId: number | undefined, rating: number): CFProblem => ({
      contestId, index: 'A', name: 'Fixture', type: 'PROGRAMMING', rating, tags: ['implementation'],
    });
    const local = makeProblem(900001, 800);
    const accepted = makeProblem(900002, 800);
    const attempted = makeProblem(900003, 800);
    const submissions = [
      { problem: accepted, contestId: accepted.contestId, verdict: 'OK' },
      { problem: attempted, contestId: attempted.contestId, verdict: 'WRONG_ANSWER' },
    ] as CFSubmission[];
    const records: PracticeRecord[] = [{
      topicId: 'sorting', contestId: local.contestId!, index: local.index, name: local.name, rating: 800,
    }];
    const masteries = new Map(PRACTICE_TOPICS.map(item => [item.id, getTopicMastery(item, [])]));
    const unavailable = [local, accepted, makeProblem(undefined, 800), makeProblem(900004, NaN),
      makeProblem(900005, 1100), { ...makeProblem(900006, 800), type: 'QUESTION' }];
    expect(getAvailableTopicIds(unavailable, submissions, records, masteries).has(topic.id)).toBe(false);
    expect(getAvailableTopicIds([...unavailable, attempted], submissions, records, masteries).has(topic.id)).toBe(true);
    expect(getLearningProblems(topic, 800, unavailable.slice(0, 4), submissions, [], records, true, true)).toEqual([]);
  });

  it('matches the previous ranking across deterministic varied histories and targets', () => {
    let seed = 54213;
    const random = (limit: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return Math.floor((seed / 0x100000000) * limit);
    };
    for (let fixture = 0; fixture < 80; fixture++) {
      const problems: CFProblem[] = Array.from({ length: 160 }, (_, i) => ({
        contestId: 1 + Math.floor(i / 4), index: ['A', 'A1', 'A2', 'B'][i % 4],
        name: `Problem ${i}`, type: 'PROGRAMMING', rating: 800 + random(21) * 100,
        tags: random(2) ? ['implementation'] : ['implementation', 'math'],
      }));
      const submissions = problems.filter(() => random(5) === 0).map(problem => ({
        problem, contestId: problem.contestId, verdict: random(3) ? 'WRONG_ANSWER' : 'OK',
      } as CFSubmission));
      const saved = problems.filter(() => random(7) === 0);
      const records: PracticeRecord[] = problems.filter(() => random(13) === 0).map(problem => ({
        topicId: topic.id, contestId: problem.contestId!, index: problem.index,
        name: problem.name, rating: problem.rating!,
      }));
      const target = 800 + random(19) * 100;
      const customTarget = Boolean(random(2));
      const fullBand = Boolean(random(2));
      expect(getLearningProblems(topic, target, problems, submissions, saved, records, customTarget, fullBand))
        .toEqual(referenceSelection(problems, submissions, saved, records, target, customTarget, fullBand));
    }
  });
});
