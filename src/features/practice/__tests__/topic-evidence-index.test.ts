import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { curatedTopicIds } from '@/features/practice/model/topicProblems';
import { getTopicMastery, getTopicProgress, indexTopicSubmissions, latestTopicAcceptance, matchesTopic, topicTarget, type PracticeRecord } from '@/features/practice/model/learning';
import type { CFProblem, CFSubmission } from '@/shared/types';

function submission(problem: CFProblem, contestId = problem.contestId, verdict = 'OK', time = 1): CFSubmission {
  return { id: time, contestId, creationTimeSeconds: time, relativeTimeSeconds: 0, problem,
    author: { contestId: contestId ?? 0, members: [{ handle: 'fixture' }] }, programmingLanguage: 'C++17',
    verdict, testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
}

function key(contestId: number | undefined, index: string): string {
  return contestId == null || !Number.isSafeInteger(contestId) || contestId <= 0 || !/^[A-Z][0-9]{0,2}$/.test(index)
    ? '' : `${contestId}/${index}`;
}

describe('shared topic evidence', () => {
  it('matches the full history rules for curated, overlapping, excluded and incomplete problems', () => {
    const tags = [...new Set(PRACTICE_TOPICS.flatMap(topic => [...topic.tags])), 'trees', 'dsu', 'fenwick tree'];
    const rows: CFSubmission[] = [];
    for (let i = 1; i <= 500; i++) {
      const problem: CFProblem = { contestId: i, index: i % 17 ? 'A' : 'invalid', name: `Fixture ${i}`,
        type: i % 19 ? 'PROGRAMMING' : 'QUESTION', rating: i % 13 ? 800 + (i % 12) * 100 : undefined,
        tags: [tags[i % tags.length], tags[(i * 7) % tags.length]] };
      rows.push(submission(problem, i % 23 ? i : 1398, i % 3 ? 'OK' : 'WRONG_ANSWER', i));
      if (i % 7 === 0) rows.push(rows[rows.length - 1]);
    }
    for (const topic of PRACTICE_TOPICS) {
      for (const id of curatedTopicIds(topic.id)) {
        const [, contest, index] = /^(\d+)([A-Z][0-9]*)$/.exec(id)!;
        rows.push(submission({ contestId: 1, index, name: id, type: 'PROGRAMMING', rating: 1600, tags: [] }, Number(contest)));
      }
    }
    rows.push(submission({ index: 'A', name: 'Missing', type: 'PROGRAMMING', rating: 1200, tags: ['implementation'] }));
    const indexed = indexTopicSubmissions(rows);
    const records: PracticeRecord[] = [{ topicId: 'implementation', contestId: 1, index: 'A', name: 'Local', rating: 1200 }];
    for (const topic of PRACTICE_TOPICS) {
      const expected = rows.filter(row => row.problem.type === 'PROGRAMMING'
        && matchesTopic(row.problem, topic, row.contestId ?? row.problem.contestId));
      expect(indexed.get(topic.id) ?? []).toEqual(expected);
      expect(getTopicMastery(topic, indexed.get(topic.id) ?? [], records)).toEqual(getTopicMastery(topic, rows, records));
      expect(latestTopicAcceptance(topic, indexed.get(topic.id) ?? [])).toBe(latestTopicAcceptance(topic, rows));
    }
    for (const target of [800, 1200, 1800, 3500, NaN]) {
      for (const custom of [false, true]) {
        const progress = getTopicProgress(rows, target, records, custom, indexed);
        for (const item of progress) {
          const floor = Math.max(item.topic.minimumRating, topicTarget(item.topic, target, custom) - 200);
          const attempted = new Set<string>();
          const solved = new Set<string>();
          for (const row of rows) {
            const p = row.problem;
            const id = key(row.contestId ?? p.contestId, p.index);
            if (!id || p.type !== 'PROGRAMMING' || !matchesTopic(p, item.topic, row.contestId ?? p.contestId)
              || p.rating === undefined || !Number.isFinite(p.rating) || p.rating < floor) continue;
            attempted.add(id);
            if (row.verdict === 'OK') solved.add(id);
          }
          const practiced = new Set(solved);
          for (const record of records) {
            const id = key(record.contestId, record.index);
            if (record.topicId === item.topic.id && id && Number.isFinite(record.rating) && record.rating >= floor) practiced.add(id);
          }
          expect(item).toMatchObject({ attempted: attempted.size, solved: solved.size, practiced: practiced.size, complete: practiced.size >= 3 });
        }
      }
    }
  });
});
