import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { MASTERY_LEVELS, masteryBand, masteryRatingOptions, masteryTarget } from '@/features/practice/model/mastery';
import { STUDY_REASONING } from '@/features/practice/study/reasoning';
import { STUDY_LABS } from '@/features/practice/study/labs';
import { STUDY_REFERENCES } from '@/features/practice/study/references';

describe('study reasoning and lab references', () => {
  it('covers every topic with distinct checks, a lab and its C++ reference', () => {
    const ids = PRACTICE_TOPICS.map(topic => topic.id).sort();
    expect(Object.keys(STUDY_REASONING).sort()).toEqual(ids);
    expect(Object.keys(STUDY_LABS).sort()).toEqual(ids);
    expect(Object.keys(STUDY_REFERENCES).sort()).toEqual(ids);
    const prompts = new Set<string>();
    for (const id of ids) {
      const reasoning = STUDY_REASONING[id];
      expect(reasoning.decision.length).toBeGreaterThan(40);
      expect(reasoning.limit.length).toBeGreaterThan(40);
      for (const { id: level } of MASTERY_LEVELS) {
        const check = reasoning.checks[level];
        expect(check.prompt.length).toBeGreaterThan(15);
        expect(check.hint.length).toBeGreaterThanOrEqual(8);
        expect(check.explanation.length).toBeGreaterThan(20);
        prompts.add(check.prompt);
      }
      const lab = STUDY_LABS[id];
      for (const text of Object.values(lab)) expect(text.length).toBeGreaterThan(10);
      expect(STUDY_REFERENCES[id]).toContain('#include <bits/stdc++.h>');
    }
    expect(prompts.size).toBe(ids.length * MASTERY_LEVELS.length);
  });

  it('keeps all difficulty choices inside their topic and level, including saved outliers', () => {
    for (const topic of PRACTICE_TOPICS) for (const { id: level } of MASTERY_LEVELS) {
      for (const target of [0, 800, 1450, 3400, 10000, NaN]) {
        const effective = masteryTarget(topic, level, target);
        const options = masteryRatingOptions(topic, level, target);
        expect(options).toContain(effective);
        expect(options).toEqual([...new Set(options)].sort((a, b) => a - b));
        for (const rating of options) {
          expect(rating).toBeGreaterThanOrEqual(topic.minimumRating);
          expect(masteryBand(topic, rating)).toBe(level);
        }
      }
    }
  });
});
