import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { chooseNextTopic, getTopicMastery, latestTopicAcceptance, type TopicProgress } from '@/features/practice/model/learning';
import { getGoalLearningPath } from '@/features/practice/model/goalLearningPath';
import { emptyMasteryBands, summarizeMastery } from '@/features/practice/model/mastery';
import { unmetPrerequisites } from '@/features/practice/model/prerequisites';
import type { CFSubmission } from '@/shared/types';

const topic = (id: string) => PRACTICE_TOPICS.find(item => item.id === id)!;
const foundation = summarizeMastery({ ...emptyMasteryBands(), foundation: 3 }, 3, 0);
const progress: TopicProgress[] = ['implementation', 'sorting', 'binary-search'].map(id => ({
  topic: topic(id), solved: 0, practiced: 0, attempted: 0, complete: false,
}));

describe('prerequisites and evidence', () => {
  it('uses foundation readiness and explicit skips in both paths', () => {
    const masteries = new Map([['implementation', foundation]]);
    expect(unmetPrerequisites(topic('sorting'), masteries)).toEqual([]);
    expect(chooseNextTopic(progress, [], masteries)?.topic.id).toBe('implementation');
    const path = getGoalLearningPath({ goal: { kind: 'topic', topicId: 'binary-search' }, masteries });
    expect(path.find(step => step.topicId === 'sorting')?.ready).toBe(true);
    expect(unmetPrerequisites(topic('binary-search'), masteries, ['sorting'])).toEqual([]);
    expect(getGoalLearningPath({ goal: { kind: 'topic', topicId: 'binary-search' }, masteries, skipped: ['sorting'] })
      .find(step => step.topicId === 'binary-search')?.ready).toBe(true);
  });

  it('deduplicates judged and manual evidence and dates only valid loaded acceptances', () => {
    const problem = { contestId: 2001, index: 'A', name: 'Example', type: 'PROGRAMMING', rating: 800, tags: ['implementation', 'sortings'] };
    const submission = { id: 1, contestId: 2001, creationTimeSeconds: 100, verdict: 'OK', problem } as CFSubmission;
    const rows = [submission, { ...submission, id: 2, creationTimeSeconds: 200 },
      { ...submission, id: 3, creationTimeSeconds: 300, verdict: 'WRONG_ANSWER' },
      { ...submission, id: 4, creationTimeSeconds: 400, problem: { ...problem, rating: undefined } }] as CFSubmission[];
    const records = [{ topicId: 'implementation', contestId: 2001, index: 'A', name: 'Example', rating: 800 },
      { topicId: 'implementation', contestId: 2002, index: 'B', name: 'Manual', rating: 800 }];
    expect(getTopicMastery(topic('implementation'), rows, records)).toMatchObject({ total: 2, accepted: 1, selfReported: 1 });
    expect(latestTopicAcceptance(topic('implementation'), rows)).toBe(200);
    expect(latestTopicAcceptance(topic('sorting'), rows)).toBe(200);
    expect(latestTopicAcceptance(topic('graphs'), rows)).toBeNull();
  });
});
