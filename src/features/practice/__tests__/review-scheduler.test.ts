import { describe, expect, it } from 'vitest';
import { createReview, dueReviews, gradeReview, reviewKey } from '@/features/practice/model/reviewScheduler';

const DAY = 86_400_000;
const problem = { contestId: 123, index: 'A1', name: 'Example', rating: 1200 };

describe('review scheduler', () => {
  it('validates canonical problem identities', () => {
    expect(reviewKey(problem)).toBe('123/A1');
    for (const invalid of [{ contestId: 0, index: 'A' }, { contestId: 1.5, index: 'A' },
      { contestId: 1, index: '../A' }, { contestId: 1, index: 'a' }]) {
      expect(reviewKey(invalid)).toBe('');
    }
  });

  it('progresses through intervals and caps the final stage', () => {
    let card = createReview(problem, 'implementation', 'accepted', 100);
    expect(card).toMatchObject({ stage: 0, dueAt: 100 + DAY, lastReviewedAt: null, revision: 0 });
    for (const [index, days] of [3, 7, 14, 30, 60, 90, 90].entries()) {
      const now = (index + 1) * DAY;
      card = gradeReview(card, 'good', now, card.revision);
      expect(card.dueAt).toBe(now + days * DAY);
      expect(card.lastReviewedAt).toBe(now);
    }
    expect(card.stage).toBe(6);
  });

  it('resets on again, keeps the interval on hard, and advances two stages on easy', () => {
    const initial = createReview(problem, 'implementation', 'manual', 0);
    const easy = gradeReview(initial, 'easy', DAY, 0);
    expect(easy).toMatchObject({ stage: 2, dueAt: 8 * DAY, revision: 1 });
    const hard = gradeReview(easy, 'hard', 8 * DAY, 1);
    expect(hard).toMatchObject({ stage: 2, dueAt: 15 * DAY, revision: 2 });
    expect(gradeReview(hard, 'again', 15 * DAY, 2)).toMatchObject({ stage: 0, dueAt: 16 * DAY, revision: 3 });
  });

  it('ignores stale revisions and preserves its inputs', () => {
    const initial = createReview(problem, 'implementation', 'self-reported', 0);
    const updated = gradeReview(initial, 'good', DAY, 0);
    expect(gradeReview(updated, 'good', DAY + 1, 0)).toBe(updated);
    expect(initial).toMatchObject({ stage: 0, revision: 0, dueAt: DAY });
    expect(initial.problem).not.toBe(problem);
  });

  it('includes the due boundary and orders by date and identity without sorting the input', () => {
    const first = createReview({ ...problem, contestId: 1 }, 'implementation', 'manual', 0);
    const second = createReview({ ...problem, contestId: 2 }, 'implementation', 'manual', 0);
    const later = createReview({ ...problem, contestId: 3 }, 'implementation', 'manual', 1);
    const cards = [later, second, first];
    expect(dueReviews(cards, DAY - 1)).toEqual([]);
    expect(dueReviews(cards, DAY)).toEqual([first, second]);
    expect(dueReviews(cards, DAY + 1)).toEqual([first, second, later]);
    expect(cards).toEqual([later, second, first]);
  });
});
