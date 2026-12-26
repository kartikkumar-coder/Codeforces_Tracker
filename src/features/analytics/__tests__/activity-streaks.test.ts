import { describe, expect, it } from 'vitest';
import { calculateActivityStreaks, getActiveDayCounts, getLocalDayKey } from '@/features/analytics/model/stats';
import type { CFSubmission } from '@/shared/types';

describe('activity calendar streaks', () => {
  it('counts submissions on either side of local midnight as different days', () => {
    const start = new Date(2026, 11, 11, 23, 55).getTime() / 1000;
    const end = new Date(2026, 11, 12, 0, 5).getTime() / 1000;
    const submissions = [start, end].map(creationTimeSeconds => ({ creationTimeSeconds })) as CFSubmission[];

    expect(getActiveDayCounts(submissions, start, end)).toEqual([
      { date: '2026-12-11', count: 1 },
      { date: '2026-12-12', count: 1 },
    ]);
  });

  it('keeps a streak through a daylight-saving weekend and while today is still empty', () => {
    const days = [7, 8, 9].map(day => getLocalDayKey(new Date(2026, 2, day, 23, 55).getTime() / 1000));
    const counts = Object.fromEntries(days.map(day => [day, 1]));

    expect(calculateActivityStreaks(counts, new Date(2026, 2, 10, 12))).toEqual({
      currentStreak: 3,
      maxStreak: 3,
      lastSubmissionDate: '2026-03-09',
    });
    expect(calculateActivityStreaks(counts, new Date(2026, 2, 11, 12)).currentStreak).toBe(0);
  });
});
