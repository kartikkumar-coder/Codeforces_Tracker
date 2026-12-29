import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_QUESTIONS, DIAGNOSTIC_VARIANTS, getDiagnosticQuestions, getDiagnosticSummary, parseDiagnosticResult } from '@/features/practice/model/goalLearningPath';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { CHECKPOINT_ITEMS } from '@/features/practice/study/checkpoints';
import { ALTERNATE_CHECKPOINT_ITEMS } from '@/features/practice/study/checkpointVariants';

describe('diagnostic variants', () => {
  it('rotates application questions deterministically while preserving original IDs', () => {
    const goal = { kind: 'topic', topicId: 'sorting' } as const;
    const first = getDiagnosticQuestions(goal);
    const result = (questions: typeof first) => ({ completedAt: 10, answers: questions.map(q => ({ questionId: q.id, optionIndex: q.correctIndex })) });
    const second = getDiagnosticQuestions(goal, result(first));
    const third = getDiagnosticQuestions(goal, result(second));
    const fourth = getDiagnosticQuestions(goal, result(third));
    for (const id of ['implementation', 'sorting']) {
      const ids = [first, second, third, fourth].map(items => items.find(q => q.topicId === id)?.id);
      expect(ids).toEqual([id + '-1', id + '-2', id + '-3', id + '-1']);
    }
    expect(getDiagnosticQuestions(goal, result(first))).toEqual(second);
    expect(parseDiagnosticResult(result(second))).toEqual(result(second));
    expect(getDiagnosticSummary(result(second).answers).correct).toBe(second.length);
    expect(parseDiagnosticResult({ completedAt: 10, answers: [{ questionId: 'sorting-1', optionIndex: 0 },
      { questionId: 'sorting-2', optionIndex: 1 }] })).toBeNull();
  });

  it('keeps all canonical records readable and gives each variant unique valid options', () => {
    const bank = [...DIAGNOSTIC_QUESTIONS, ...DIAGNOSTIC_VARIANTS];
    expect(new Set(bank.map(q => q.id)).size).toBe(bank.length);
    for (const q of bank) {
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThan(q.options.length);
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(parseDiagnosticResult({ completedAt: 1, answers: [{ questionId: q.id, optionIndex: q.correctIndex }] })).not.toBeNull();
    }
  });

  it('rotates every topic through three stable questions without exposing checkpoint prompts', () => {
    for (const topic of PRACTICE_TOPICS) {
      const goal = { kind: 'topic', topicId: topic.id } as const;
      const first = getDiagnosticQuestions(goal);
      const result = (questions: typeof first) => ({ completedAt: 10,
        answers: questions.map(q => ({ questionId: q.id, optionIndex: q.correctIndex })) });
      const second = getDiagnosticQuestions(goal, result(first));
      const third = getDiagnosticQuestions(goal, result(second));
      const fourth = getDiagnosticQuestions(goal, result(third));
      const selected = [first, second, third, fourth].map(items => items.find(q => q.topicId === topic.id)!);
      expect(selected.map(q => q.id), topic.id).toEqual([1, 2, 3, 1].map(n => `${topic.id}-${n}`));
      expect(new Set(selected.slice(0, 3).map(q => q.prompt)).size, topic.id).toBe(3);
      const checkpointPrompts = [...CHECKPOINT_ITEMS[topic.id], ...ALTERNATE_CHECKPOINT_ITEMS[topic.id]].map(q => q.prompt);
      for (const q of selected.slice(1, 3)) {
        expect(checkpointPrompts, topic.id).not.toContain(q.prompt);
        expect(parseDiagnosticResult({ completedAt: 10, answers: [{ questionId: q.id, optionIndex: q.correctIndex }] })).not.toBeNull();
      }
      expect(getDiagnosticSummary(result(third).answers).correct).toBe(third.length);
    }
  });
});
