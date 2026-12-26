import { describe, expect, it } from 'vitest';
import {
  formatAxisNumber,
  formatDelta,
  formatPercent,
  heatmapBucket,
  heatmapBucketRanges,
  niceCountDomain,
  niceRatingDomain,
  safePercent,
  safeRatio,
  truncateLabel,
} from '@/shared/components/charts/chartScales';

describe('niceRatingDomain', () => {
  it('widens an all-equal series so the axis is not collapsed', () => {
    const domain = niceRatingDomain([1500, 1500]);
    expect(domain.min).toBe(1400);
    expect(domain.max).toBe(1600);
    expect(domain.max).toBeGreaterThan(domain.min);
  });

  it('never runs below zero', () => {
    const domain = niceRatingDomain([0, 0]);
    expect(domain.min).toBe(0);
    expect(domain.max).toBe(100);
  });

  it('snaps every tick to the step', () => {
    const domain = niceRatingDomain([1500, 1600]);
    expect(domain.min).toBeLessThanOrEqual(1500);
    expect(domain.max).toBeGreaterThanOrEqual(1600);
    expect(domain.ticks.length).toBeLessThanOrEqual(7);
    for (const tick of domain.ticks) {
      expect(Number.isFinite(tick)).toBe(true);
      expect(tick % domain.step).toBe(0);
    }
  });

  it('stays defined for an empty series', () => {
    const domain = niceRatingDomain([]);
    expect(domain.min).toBe(0);
    expect(domain.max).toBeGreaterThan(domain.min);
    expect(domain.ticks.length).toBeGreaterThan(1);
  });
});

describe('niceCountDomain', () => {
  it('always starts a count axis at zero', () => {
    const domain = niceCountDomain([0, 0, 0]);
    expect(domain.min).toBe(0);
    expect(domain.max).toBeGreaterThanOrEqual(1);
  });

  it('covers the data maximum', () => {
    const domain = niceCountDomain([3, 17, 42]);
    expect(domain.min).toBe(0);
    expect(domain.max).toBeGreaterThanOrEqual(42);
    for (const tick of domain.ticks) {
      expect(Number.isFinite(tick)).toBe(true);
      expect(tick).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('zero-safe percentages', () => {
  it('returns zero instead of NaN for a zero total', () => {
    expect(safePercent(1, 0)).toBe(0);
    expect(safePercent(1, -5)).toBe(0);
  });

  it('formats without NaN', () => {
    expect(formatPercent(1, 0)).toBe('0.0%');
    expect(formatPercent(1, 0)).not.toContain('NaN');
    expect(formatPercent(25, 100)).toBe('25.0%');
  });

  it('returns zero instead of Infinity for a zero denominator', () => {
    expect(safeRatio(1, 0)).toBe(0);
  });
});

describe('formatDelta', () => {
  it('carries a glyph so the value is never colour-only', () => {
    expect(formatDelta(5).glyph).toBe('▲');
    expect(formatDelta(5).tone).toBe('positive');
    expect(formatDelta(-5).glyph).toBe('▼');
    expect(formatDelta(-5).tone).toBe('negative');
    expect(formatDelta(0).tone).toBe('neutral');
    expect(formatDelta(0).glyph).toBe('');
  });

  it('treats a non-finite value as neutral', () => {
    expect(formatDelta(Number.NaN).tone).toBe('neutral');
    expect(formatDelta(Number.POSITIVE_INFINITY).tone).toBe('neutral');
  });
});

describe('heatmap buckets', () => {
  it('keeps an empty series in bucket zero', () => {
    expect(heatmapBucket(0, 0)).toBe(0);
    expect(heatmapBucket(0, 10)).toBe(0);
  });

  it('matches the ranges the legend prints', () => {
    expect(heatmapBucket(2, 10)).toBe(1);
    expect(heatmapBucket(4, 10)).toBe(2);
    expect(heatmapBucket(7, 10)).toBe(3);
    expect(heatmapBucket(10, 10)).toBe(4);
  });

  it('never produces a non-finite range', () => {
    const ranges = heatmapBucketRanges(0);
    expect(ranges).toHaveLength(4);
    for (const range of ranges) {
      expect(Number.isFinite(range.min)).toBe(true);
      expect(Number.isFinite(range.max)).toBe(true);
    }
  });
});

describe('axis formatting', () => {
  it('separates thousands', () => {
    expect(formatAxisNumber(1482)).toBe('1,482');
    expect(formatAxisNumber(Number.NaN)).toBe('0');
  });

  it('truncates a long label', () => {
    expect(truncateLabel('abcdefghij', 5).length).toBeLessThanOrEqual(5);
    expect(truncateLabel('abc', 5)).toBe('abc');
  });
});
