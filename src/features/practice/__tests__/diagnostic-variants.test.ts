import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_QUESTIONS, DIAGNOSTIC_VARIANTS, getDiagnosticQuestions, getDiagnosticSummary, parseDiagnosticResult } from '@/features/practice/model/goalLearningPath';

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
      expect(parseDiagnosticResult({ completedAt: 1, answers: [{ questionId: q.id, optionIndex: q.correctIndex }] })).not.toBeNull();
    }
  });
});
