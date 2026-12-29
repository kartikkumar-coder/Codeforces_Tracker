import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateLearnerCosts } from './learner-service-costs.mjs';

const fixture = {
  period: '2026-12', basis: 'scenario', learnerDefinition: 'signed-in-practice', activeLearners: 10,
  usage: { requests: 1e6, rowsRead: 2e6, rowsWritten: 3e6, storageGbMonths: 2, supportMinutes: 30 },
  rates: { requestCentsPerMillion: 100, readCentsPerMillion: 10, writeCentsPerMillion: 20,
    storageCentsPerGbMonth: 50, supportCentsPerHour: 1200, fixedCents: 20 },
};

test('separates usage, support and fixed costs per active learner', () => {
  const report = calculateLearnerCosts(fixture);
  assert.deepEqual(report.costsCents, { requests: 100, databaseReads: 20, databaseWrites: 60,
    storage: 100, support: 600, fixed: 20 });
  assert.equal(report.totalCents, 900);
  assert.equal(report.centsPerActiveLearner, 90);
  assert.equal(calculateLearnerCosts({ ...fixture, activeLearners: 0 }).centsPerActiveLearner, null);
});

test('rejects incomplete, private, malformed and negative inputs', () => {
  for (const input of [null, { ...fixture, period: '2026-13' }, { ...fixture, activeLearners: -1 },
    { ...fixture, email: 'not-aggregate' }, { ...fixture, usage: { ...fixture.usage, requests: Infinity } },
    { ...fixture, rates: { ...fixture.rates, fixedCents: undefined } }]) {
    assert.throws(() => calculateLearnerCosts(input));
  }
});
