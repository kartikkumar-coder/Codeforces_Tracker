import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { emptyMasteryBands, summarizeMastery, type TopicMastery } from '@/features/practice/model/mastery';
import {
  DIAGNOSTIC_QUESTIONS, getDiagnosticQuestions, getDiagnosticSummary, getGoalLearningPath,
  parseDiagnosticResult, parseLearningGoal,
} from '@/features/practice/model/goalLearningPath';

const empty = new Map<string, TopicMastery>();
const foundation = () => summarizeMastery({ ...emptyMasteryBands(), foundation: 3 }, 3, 0);

describe('goal based learning paths', () => {
  it('validates goals and rejects unknown or out of range values', () => {
    expect(parseLearningGoal({ kind: 'rating', rating: 1400 })).toEqual({ kind: 'rating', rating: 1400 });
    expect(parseLearningGoal({ kind: 'topic', topicId: 'graphs' })).toEqual({ kind: 'topic', topicId: 'graphs' });
    for (const value of [null, {}, { kind: 'rating', rating: NaN }, { kind: 'rating', rating: 3501 },
      { kind: 'rating', rating: 1450 },
      { kind: 'topic', topicId: 'missing' }]) expect(parseLearningGoal(value)).toBeNull();
  });

  it('orders prerequisites before a topic and marks unavailable and blocked steps', () => {
    const steps = getGoalLearningPath({ goal: { kind: 'topic', topicId: 'binary-search' }, masteries: empty,
      availableTopicIds: new Set(['implementation', 'binary-search']) });
    expect(steps.map(s => s.topicId)).toEqual(['implementation', 'sorting', 'binary-search']);
    expect(steps[0]).toMatchObject({ ready: true, available: true, blockedBy: [] });
    expect(steps[1]).toMatchObject({ ready: false, available: false, blockedBy: ['implementation'] });
    expect(steps[2]).toMatchObject({ ready: false, blockedBy: ['sorting'] });
    const progressed = new Map([['implementation', foundation()], ['sorting', foundation()]]);
    expect(getGoalLearningPath({ goal: { kind: 'topic', topicId: 'binary-search' }, masteries: progressed }).at(-1))
      .toMatchObject({ ready: true, blockedBy: [] });
  });

  it('limits rating paths to reachable topics and does not treat quiz answers as mastery', () => {
    const goal = { kind: 'rating' as const, rating: 800 };
    const diagnostic = { completedAt: 1, answers: [{ questionId: 'prefix-sums-1', optionIndex: 0 }] };
    const steps = getGoalLearningPath({ goal, masteries: empty, diagnostic });
    expect(steps.every(step => PRACTICE_TOPICS.find(t => t.id === step.topicId)!.minimumRating <= 800)).toBe(true);
    expect(steps.find(s => s.topicId === 'prefix-sums')?.reason).toContain('first');
    expect(empty.size).toBe(0);
    expect(getGoalLearningPath({ goal, masteries: empty, diagnostic })).toEqual(steps);
  });

  it('moves past prerequisites once their foundation is complete', () => {
    const masteries = new Map([['implementation', foundation()], ['sorting', foundation()]]);
    const steps = getGoalLearningPath({ goal: { kind: 'topic', topicId: 'binary-search' }, masteries });
    expect(steps.map(step => step.topicId)).toEqual(['binary-search']);
    expect(steps[0].ready).toBe(true);
    const ratingSteps = getGoalLearningPath({ goal: { kind: 'rating', rating: 800 }, masteries });
    expect(ratingSteps.some(step => step.topicId === 'implementation')).toBe(false);
  });

  it('orders every topic prerequisite before its dependents across the full rating range', () => {
    for (const topic of PRACTICE_TOPICS) {
      const path = getGoalLearningPath({ goal: { kind: 'topic', topicId: topic.id }, masteries: empty });
      const positions = new Map(path.map((step, index) => [step.topicId, index]));
      expect(positions.size).toBe(path.length);
      expect(path.at(-1)?.topicId).toBe(topic.id);
      for (const step of path) {
        const definition = PRACTICE_TOPICS.find(item => item.id === step.topicId)!;
        expect(step.blockedBy).toEqual(definition.prerequisites);
        for (const prerequisite of definition.prerequisites) {
          expect(positions.get(prerequisite)).toBeLessThan(positions.get(step.topicId)!);
        }
      }
    }
    for (let rating = 800; rating <= 3500; rating += 100) {
      const path = getGoalLearningPath({ goal: { kind: 'rating', rating }, masteries: empty });
      expect(path.every(step => PRACTICE_TOPICS.find(topic => topic.id === step.topicId)!.minimumRating <= rating)).toBe(true);
    }
  });
});

describe('diagnostic questions', () => {
  it('samples later eligible topics for higher rating goals and keeps immediate prerequisites for long topic chains', () => {
    const high = getDiagnosticQuestions({ kind: 'rating', rating: 1600 });
    const low = getDiagnosticQuestions({ kind: 'rating', rating: 800 });
    expect(high).toHaveLength(5);
    expect(high[0].topicId).toBe('implementation');
    expect(high.at(-1)?.topicId).toBe('segment-tree');
    expect(low.every(q => PRACTICE_TOPICS.find(t => t.id === q.topicId)!.minimumRating <= 800)).toBe(true);
    const focused = getDiagnosticQuestions({ kind: 'topic', topicId: 'divide-conquer' }).map(q => q.topicId);
    expect(focused).toHaveLength(5);
    expect(focused).toEqual(expect.arrayContaining(['binary-search', 'backtracking', 'divide-conquer']));
    expect(focused.indexOf('binary-search')).toBeLessThan(focused.indexOf('divide-conquer'));
    expect(focused.indexOf('backtracking')).toBeLessThan(focused.indexOf('divide-conquer'));
  });

  it('covers every topic with valid answers and selects five questions including the goal', () => {
    expect(new Set(DIAGNOSTIC_QUESTIONS.map(q => q.id)).size).toBe(DIAGNOSTIC_QUESTIONS.length);
    for (const topic of PRACTICE_TOPICS) {
      const questions = getDiagnosticQuestions({ kind: 'topic', topicId: topic.id });
      expect(questions.length).toBeGreaterThanOrEqual(3);
      expect(questions.length).toBeLessThanOrEqual(5);
      expect(questions.some(q => q.topicId === topic.id)).toBe(true);
      expect(questions.every(q => q.correctIndex >= 0 && q.correctIndex < q.options.length && !!q.explanation)).toBe(true);
    }
  });

  it('accepts partial results and rejects duplicate, malformed and unknown answers', () => {
    const answer = { questionId: 'implementation-1', optionIndex: 1 };
    expect(parseDiagnosticResult({ answers: [answer], completedAt: 100 })).toEqual({ answers: [answer], completedAt: 100 });
    for (const answers of [[answer, answer], [{ ...answer, optionIndex: 99 }], [{ ...answer, questionId: 'unknown' }]]) {
      expect(parseDiagnosticResult({ answers, completedAt: 100 })).toBeNull();
    }
    expect(parseDiagnosticResult({ answers: [answer], completedAt: -1 })).toBeNull();
    expect(getDiagnosticSummary([answer, { questionId: 'prefix-sums-1', optionIndex: 0 }]))
      .toEqual({ answered: 2, correct: 1, weakTopicIds: ['prefix-sums'], confidence: 'low' });
  });
});
