import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { DIAGNOSTIC_QUESTIONS } from '@/features/practice/model/goalLearningPath';
import { MASTERY_LEVELS } from '@/features/practice/model/mastery';
import { MASTERY_STUDY, DEEP_STUDY } from '@/features/practice/model/masteryStudy';
import { CHECKPOINT_ITEMS } from '@/features/practice/study/checkpoints';
import { ALTERNATE_CHECKPOINT_ITEMS } from '@/features/practice/study/checkpointVariants';
import { STUDY_REASONING } from '@/features/practice/study/reasoning';

describe('curriculum correctness boundaries', () => {
  it('keeps every prerequisite earlier in the curriculum and supplies every study level', () => {
    const positions = new Map(PRACTICE_TOPICS.map((topic, index) => [topic.id, index]));
    expect(positions.size).toBe(PRACTICE_TOPICS.length);
    for (const topic of PRACTICE_TOPICS) {
      for (const prerequisite of topic.prerequisites) {
        expect(positions.has(prerequisite), `${topic.id} requires ${prerequisite}`).toBe(true);
        expect(positions.get(prerequisite)!).toBeLessThan(positions.get(topic.id)!);
      }
      for (const { id: level } of MASTERY_LEVELS) {
        expect(MASTERY_STUDY[topic.id]?.[level]?.theory.length).toBeGreaterThan(0);
        expect(STUDY_REASONING[topic.id]?.checks[level]?.explanation.length).toBeGreaterThan(20);
      }
      expect(DEEP_STUDY[topic.id]?.length).toBeGreaterThan(0);
    }
  });

  it('keeps diagnostic and checkpoint answer choices distinct and valid', () => {
    for (const question of DIAGNOSTIC_QUESTIONS) {
      expect(new Set(question.options).size).toBe(question.options.length);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(question.options.length);
    }
    for (const topic of PRACTICE_TOPICS) {
      for (const item of [...CHECKPOINT_ITEMS[topic.id], ...ALTERNATE_CHECKPOINT_ITEMS[topic.id]]) {
        expect(new Set([item.correct, ...item.alternatives]).size).toBe(3);
        expect(item.explanation.length).toBeGreaterThan(20);
      }
    }
  });

  it('traces the corrected window and interval-merge examples', () => {
    const a = [2, 1, 3, 1];
    let left = 0, sum = 0;
    const windows: number[][] = [];
    for (let right = 0; right < a.length; right++) {
      sum += a[right];
      while (sum > 4) sum -= a[left++];
      windows.push(a.slice(left, right + 1));
    }
    expect(windows).toEqual([[2], [2, 1], [1, 3], [3, 1]]);
    expect(MASTERY_STUDY['two-pointers'].developing.example.join(' ')).toContain('[1,3] with sum 4');

    const piles = [2, 1, 3];
    const total = piles.reduce((x, y) => x + y, 0);
    expect([piles[0] + piles[1] + total, piles[1] + piles[2] + total]).toEqual([9, 10]);
    expect(MASTERY_STUDY.dp.advanced.example.join(' ')).toContain('[2,1] | [3]');
  });
});
