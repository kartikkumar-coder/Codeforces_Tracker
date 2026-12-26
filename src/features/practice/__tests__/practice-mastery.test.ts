import { describe, expect, it, vi } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getTopicMastery, mergeLearningPreferences, readLearningPreferences, type PracticeRecord } from '@/features/practice/model/learning';
import {
  emptyMasteryBands, MASTERY_LEVELS, masteryBand, masteryBoundaries, masteryRange, masteryTarget, studyKey, summarizeMastery,
} from '@/features/practice/model/mastery';
import { DEEP_STUDY, MASTERY_STUDY } from '@/features/practice/model/masteryStudy';
import type { CFProblem, CFSubmission } from '@/shared/types';

const topic = PRACTICE_TOPICS[0];
function problem(id: number, rating: number, tags = ['implementation']): CFProblem {
  return { contestId: id, index: 'A', name: 'Problem ' + id, type: 'PROGRAMMING', rating, tags };
}
function submission(p: CFProblem, verdict = 'OK'): CFSubmission {
  return {
    id: p.contestId ?? 0, contestId: p.contestId, creationTimeSeconds: 1, relativeTimeSeconds: 0,
    problem: p, author: { contestId: p.contestId ?? 0, members: [{ handle: 'learner' }] },
    programmingLanguage: 'C++17', verdict, testset: 'TESTS', passedTestCount: 0,
    timeConsumedMillis: 0, memoryConsumedBytes: 0,
  };
}

describe('topic mastery', () => {
  it('provides four nonoverlapping rating bands and study units for every topic', () => {
    for (const current of PRACTICE_TOPICS) {
      const [a, b, c] = masteryBoundaries(current);
      expect(current.minimumRating).toBeLessThan(a);
      expect(a).toBeLessThan(b);
      expect(b).toBeLessThan(c);
      expect([current.minimumRating, a - 1, a, b - 1, b, c - 1, c].map(r => masteryBand(current, r)))
        .toEqual(['foundation', 'foundation', 'developing', 'developing', 'proficient', 'proficient', 'advanced']);
      expect(masteryTarget(current, 'foundation', 9999)).toBe(a - 100);
      expect(masteryTarget(current, 'advanced', 0)).toBe(c);
      for (const level of MASTERY_LEVELS) {
        expect(masteryRange(current, level.id)).toBeTruthy();
        const chapter = MASTERY_STUDY[current.id]?.[level.id];
        expect(chapter.title.length).toBeGreaterThan(5);
        expect(chapter.theory.length).toBeGreaterThanOrEqual(2);
        expect(chapter.steps.length).toBeGreaterThanOrEqual(3);
        expect(chapter.example.length).toBeGreaterThanOrEqual(4);
        expect(chapter.pitfalls.length).toBeGreaterThanOrEqual(2);
        expect(chapter.complexity).toBeTruthy();
        expect(chapter.practice).toBeTruthy();
        if (level.id === 'advanced') expect(chapter.code?.length).toBeGreaterThan(60);
      }
      expect(DEEP_STUDY[current.id]).toHaveLength(2);
      for (const dive of DEEP_STUDY[current.id]) {
        expect(dive.theory.length).toBeGreaterThanOrEqual(2);
        expect(dive.example.length).toBeGreaterThanOrEqual(3);
        expect(dive.takeaway).toBeTruthy();
      }
    }
  });

  it('counts distinct accepted and self reported problems once, preferring acceptance', () => {
    const p = problem(1, 1000);
    const records: PracticeRecord[] = [
      { topicId: topic.id, contestId: 1, index: 'A', name: 'One', rating: 800 },
      { topicId: topic.id, contestId: 2, index: 'A', name: 'Two', rating: 1200 },
      { topicId: topic.id, contestId: 2, index: 'A', name: 'Two', rating: 1200 },
      { topicId: topic.id, contestId: 3, index: 'A', name: 'Too easy', rating: 700 },
      { topicId: 'dp', contestId: 4, index: 'A', name: 'Other', rating: 1600 },
    ];
    const mastery = getTopicMastery(topic, [submission(p), submission(p), submission(problem(5, 1500), 'WRONG_ANSWER'),
      submission(problem(6, 1600, ['dp'])), submission({ ...problem(7, 1600), rating: undefined }),
      submission({ ...problem(8, 1600), type: 'QUESTION' })], records);
    expect(mastery).toMatchObject({ total: 2, accepted: 1, selfReported: 1,
      bands: { foundation: 0, developing: 1, proficient: 1, advanced: 0 }, rank: 'Starting' });
  });

  it('requires increasing difficulty as well as distinct problem totals', () => {
    const bands = emptyMasteryBands();
    expect(summarizeMastery(bands, 0, 0).rank).toBe('Starting');
    expect(summarizeMastery({ ...bands, foundation: 15 }, 15, 0)).toMatchObject({
      rank: 'Foundation', completedLevels: 1, nextLevel: 'developing', nextBandRemaining: 2,
    });
    expect(summarizeMastery({ ...bands, foundation: 8, developing: 4 }, 12, 0).rank).toBe('Developing');
    expect(summarizeMastery({ ...bands, foundation: 8, developing: 2, proficient: 3, advanced: 2 }, 15, 0))
      .toMatchObject({ rank: 'Mastered', completedLevels: 4, nextBandRemaining: 0 });
  });

  it('validates study marks and preserves both sets when importing guest progress', () => {
    const valid = studyKey(topic.id, 'foundation');
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({ studied: [valid, valid, 'missing:advanced', 42] }));
    expect(readLearningPreferences('key').studied).toEqual([valid]);
    const empty = { selectedTopic: null, read: [], skipped: [], practiced: [] };
    expect(mergeLearningPreferences({ ...empty, studied: [valid] }, { ...empty, studied: [valid, studyKey('dp', 'advanced')] }).studied)
      .toEqual([valid, studyKey('dp', 'advanced')]);
  });
});
