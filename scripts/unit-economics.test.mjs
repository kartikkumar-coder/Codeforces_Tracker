import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateContribution } from './unit-economics.mjs';

const assumptions = {
  visitors: 1000, 'conversion-bps': 100, 'price-cents': 500, 'fee-bps': 300,
  'fee-cents': 30, 'refund-bps': 1000, 'infra-cents': 1000,
  'support-minutes-per-sale': 6, 'support-hourly-cents': 1000,
};

test('includes refunds, retained fees and support costs', () => {
  assert.deepEqual(estimateContribution(assumptions), {
    expectedSales: 10, grossCents: 5000, refundCents: 500, feeCents: 450,
    supportCents: 1000, infrastructureCents: 1000, contributionCents: 2050,
    breakEvenVisitors: 328,
  });
});

test('handles zero visitors and nonpositive contribution', () => {
  assert.equal(estimateContribution({ ...assumptions, visitors: 0 }).breakEvenVisitors, 328);
  assert.equal(estimateContribution({ ...assumptions, 'refund-bps': 10000 }).breakEvenVisitors, null);
});

test('rejects missing and out-of-range assumptions', () => {
  assert.throws(() => estimateContribution({ ...assumptions, visitors: -1 }));
  assert.throws(() => estimateContribution({ ...assumptions, 'fee-bps': 10001 }));
  assert.throws(() => estimateContribution({ ...assumptions, 'price-cents': undefined }));
});
