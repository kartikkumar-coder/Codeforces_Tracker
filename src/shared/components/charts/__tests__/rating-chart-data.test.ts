import { describe, expect, it } from 'vitest';
import { buildRatingModel, formatTimeAxisLabel, ratingTableData } from '@/shared/components/charts/ratingChartModel';

describe('rating chart data', () => {
  it('uses actual elapsed time for strictly ordered dates', () => {
    const model = buildRatingModel([
      { label: 'A', rating: 1000, change: 0, date: 1700000000 },
      { label: 'B', rating: 1100, change: 100, date: 1700086400 },
      { label: 'C', rating: 1200, change: 100, date: 1700864000 },
    ], true);
    expect(model.timeDomain).toEqual([1700000000, 1700864000]);
    expect(model.points.map((point) => point.timestamp)).toEqual([1700000000, 1700086400, 1700864000]);
    expect(formatTimeAxisLabel(1700000000, 10 * 86400)).toBe('Nov 14');
  });

  it('falls back to the supplied order for missing, invalid, duplicate or reversed dates', () => {
    for (const dates of [[undefined, 10], [NaN, 10], [10, 10], [20, 10], [1e30, 10]]) {
      const model = buildRatingModel(dates.map((date, index) => ({ label: String(index), rating: 1000, change: 0, date })), true);
      expect(model.timeDomain).toBeUndefined();
    }
  });

  it('shows newest first with UTC dates and preserves unknown and derived changes', () => {
    expect(ratingTableData([
      { label: 'First', rating: 1500, change: 0, changeSource: 'unknown', date: 1700000000 },
      { label: 'Second', rating: 1600, change: 100, changeSource: 'derived', date: NaN },
      { label: 'Third', rating: 1550, change: -50, changeSource: 'official', date: 1700086400 },
    ]).rows).toEqual([
      ['Third', '2023-11-15', '1,550', '-50'],
      ['Second', 'Unknown', '1,600', '+100 (derived)'],
      ['First', '2023-11-14', '1,500', 'Unknown'],
    ]);
  });
});
