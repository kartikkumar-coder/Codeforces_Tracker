import { describe, expect, it, vi } from 'vitest';
import { PRACTICE_CHECKS, PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { PRACTICE_GUIDES } from '@/features/practice/model/guides';
import {
  chooseNextTopic, getLearningProblems, getTopicProgress, learningStorageKey,
  mergeLearningPreferences, readLearningPreferences, topicTarget, type PracticeRecord,
} from '@/features/practice/model/learning';
import { claimLegacyTarget, practiceTargetScope, readPracticeTargets, writePracticeTargets } from '@/features/practice/model/targets';
import type { CFProblem, CFSubmission } from '@/shared/types';

function problem(id: number, rating: number, tags = ['implementation']): CFProblem {
  return { contestId: id, index: 'A', name: 'Problem ' + id, type: 'PROGRAMMING', rating, tags };
}

function submission(p: CFProblem, verdict = 'OK'): CFSubmission {
  return {
    id: (p.contestId ?? 0) * 10, contestId: p.contestId, creationTimeSeconds: 1, relativeTimeSeconds: 0,
    problem: p, author: { contestId: p.contestId ?? 0, members: [{ handle: 'learner' }] },
    programmingLanguage: 'C++17', verdict, testset: 'TESTS', passedTestCount: 0,
    timeConsumedMillis: 0, memoryConsumedBytes: 0,
  };
}

const implementation = PRACTICE_TOPICS[0];

describe('guided practice', () => {
  it('has a lesson, recall check and outline for every topic with earlier prerequisites', () => {
    const seen = new Set<string>();
    for (const topic of PRACTICE_TOPICS) {
      expect(seen.has(topic.id)).toBe(false);
      expect(topic.prerequisites.every(id => seen.has(id))).toBe(true);
      expect(topic.tags.length).toBeGreaterThan(0);
      expect(topic.steps.length).toBeGreaterThanOrEqual(3);
      expect(topic.hints.length).toBeGreaterThanOrEqual(2);
      expect(PRACTICE_CHECKS[topic.id]?.answer).toBeTruthy();
      expect(PRACTICE_GUIDES[topic.id]?.outline).toBeTruthy();
      seen.add(topic.id);
    }
  });

  it('counts distinct accepted problems at the selected level and deduplicates local records', () => {
    const first = problem(1, 1200);
    const records: PracticeRecord[] = [
      { topicId: 'implementation', contestId: 1, index: 'A', name: 'First', rating: 1200 },
      { topicId: 'implementation', contestId: 2, index: 'A', name: 'Second', rating: 1200 },
    ];
    const progress = getTopicProgress([
      submission(first), submission(first), submission(problem(3, 800)), submission(problem(4, 1200), 'WRONG_ANSWER'),
    ], 1200, records)[0];
    expect(progress).toMatchObject({ solved: 1, practiced: 2, attempted: 2, complete: false });
    expect(getTopicProgress([submission(first), submission(problem(3, 1200))], 1200, records)[0].complete).toBe(true);
  });

  it('starts with foundations and prioritizes eligible topics with repeated difficulty', () => {
    const progress = getTopicProgress([], 1000);
    expect(chooseNextTopic(progress, [])?.topic.id).toBe('implementation');
    const updated = progress.map(item => item.topic.id === 'implementation'
      ? { ...item, complete: true }
      : item.topic.id === 'sorting' ? { ...item, attempted: 5, solved: 1 } : item);
    expect(chooseNextTopic(updated, [])?.topic.id).toBe('sorting');
    expect(chooseNextTopic(progress, ['implementation'])?.topic.id).toBe('brute-force');
    expect(chooseNextTopic(progress.map(item => ({ ...item, complete: true })), [])).toBeNull();
  });

  it('does not count malformed local identities or non-finite ratings as progress', () => {
    const records: PracticeRecord[] = [
      { topicId: 'implementation', contestId: 0, index: 'A', name: 'Invalid', rating: 1200 },
      { topicId: 'implementation', contestId: 1, index: '../A', name: 'Invalid', rating: 1200 },
      { topicId: 'implementation', contestId: 2, index: 'A', name: 'Invalid', rating: Infinity },
    ];
    expect(getTopicProgress([], 1200, records)[0]).toMatchObject({ solved: 0, practiced: 0, complete: false });
  });

  it('offers a resume item and distinct graded problems without solved or unrelated items', () => {
    const problems = [problem(1, 1000), problem(2, 1200), problem(3, 1400), problem(4, 1200),
      problem(5, 1200, ['dp']), problem(6, 1200), problem(7, 1200)];
    const suggestions = getLearningProblems(implementation, 1200, problems,
      [submission(problems[3]), submission(problems[5], 'WRONG_ANSWER')], [{ contestId: 7, index: 'A' }]);
    expect(suggestions.map(item => item.step)).toEqual(['Continue', 'Warm-up', 'Core practice', 'Stretch']);
    expect(suggestions[0]).toMatchObject({ problem: { contestId: 7 }, prior: 'saved' });
    expect(new Set(suggestions.map(item => item.problem.contestId)).size).toBe(suggestions.length);
    expect(suggestions.some(item => [4, 5].includes(item.problem.contestId))).toBe(false);
    expect(topicTarget(PRACTICE_TOPICS.find(topic => topic.id === 'segment-tree')!, 800)).toBe(1600);
    expect(topicTarget(implementation, 3400)).toBe(1400);
    expect(topicTarget(implementation, 3400, true)).toBe(3400);
  });

  it('ignores malformed storage and scopes browser records by account and handle', () => {
    vi.mocked(localStorage.getItem).mockReturnValue('{invalid');
    expect(readLearningPreferences('key').practiced).toEqual([]);
    expect(learningStorageKey(null, 'Alice')).toBe(learningStorageKey(null, 'alice'));
    expect(learningStorageKey('account', 'alice')).not.toBe(learningStorageKey(null, 'alice'));
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({
      selectedTopic: 'missing', read: ['dp', 'missing'], skipped: ['graphs'],
      practiced: [{ topicId: 'dp', contestId: 1, index: 'A', name: 'Valid', rating: 1400 },
        { topicId: 'missing', contestId: -1, index: '../', name: 'Invalid', rating: 0 }],
    }));
    expect(readLearningPreferences('key')).toMatchObject({
      selectedTopic: null, read: ['dp'], skipped: ['graphs'], practiced: [{ topicId: 'dp', contestId: 1 }],
    });
  });

  it('excludes non-programming tasks from lessons and progress', () => {
    const question = { ...problem(8, 1200), type: 'QUESTION' };
    expect(getLearningProblems(implementation, 1200, [question], [], [])).toEqual([]);
    expect(getTopicProgress([submission(question)], 1200)[0]).toMatchObject({ solved: 0, attempted: 0 });
  });

  it('never recommends a problem too easy to count toward the topic', () => {
    const tooEasy = problem(9, 900);
    const warmup = problem(10, 1000);
    const picks = getLearningProblems(implementation, 1200, [tooEasy, warmup], [], []);
    expect(picks.map(item => item.problem.contestId)).toEqual([10]);
    expect(getTopicProgress([submission(warmup)], 1200)[0].solved).toBe(1);
  });

  it('merges guest progress without duplicating records or replacing the profile selection', () => {
    const record: PracticeRecord = { topicId: 'implementation', contestId: 1, index: 'A', name: 'First', rating: 1200 };
    const merged = mergeLearningPreferences(
      { selectedTopic: 'sorting', read: ['sorting'], skipped: [], practiced: [record] },
      { selectedTopic: 'graphs', read: ['sorting', 'graphs'], skipped: ['greedy'],
        practiced: [record, { ...record, contestId: 2 }] },
    );
    expect(merged).toMatchObject({ selectedTopic: 'sorting', read: ['sorting', 'graphs'], skipped: ['greedy'] });
    expect(merged.practiced.map(item => item.contestId).sort()).toEqual([1, 2]);
  });

  it('restores valid per-profile targets and ignores malformed entries', () => {
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify([['alpha', 1400], ['beta', 1800], ['bad', -1], ['bad2', '1200']]));
    const targets = readPracticeTargets();
    expect([...targets]).toEqual([['alpha', 1400], ['beta', 1800]]);
    writePracticeTargets(targets);
    expect(localStorage.setItem).toHaveBeenCalledWith('cf-tracker-practice-targets-v1', JSON.stringify([...targets]));
  });

  it('claims a legacy target once and isolates subsequent account preferences', () => {
    const legacy = new Map([['alpha', 1700]]);
    const first = claimLegacyTarget(legacy, 'account-a', 'alpha');
    expect(first.get(practiceTargetScope('account-a', 'ALPHA'))).toBe(1700);
    expect(first.has('alpha')).toBe(false);
    const second = claimLegacyTarget(first, 'account-b', 'alpha');
    expect(second.has(practiceTargetScope('account-b', 'alpha'))).toBe(false);
    expect(legacy.get('alpha')).toBe(1700);
  });
});
