import assert from 'node:assert/strict';
import test from 'node:test';
import { differenceInterval, evaluateExperiment, wilsonInterval } from './evaluate-experiment.mjs';

const plan = {
  experimentId: 'lesson-entry', primaryMetric: 'Completed plans per assigned visitor',
  guardrailMetric: 'Visitors reporting a blocker', startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-01-15T00:00:00Z', minimumPerArm: 1000,
  minimumImprovementBps: 100, maximumGuardrailIncreaseBps: 100,
};
const results = {
  experimentId: plan.experimentId, startsAt: plan.startsAt, endsAt: plan.endsAt,
  asOf: plan.endsAt, control: { assigned: 10000, completed: 3000, guardrailEvents: 100 },
  variant: { assigned: 10000, completed: 3500, guardrailEvents: 100 },
};

test('Wilson intervals handle zero and full counts', () => {
  assert.equal(wilsonInterval(0, 100).lower, 0);
  assert.equal(wilsonInterval(100, 100).upper, 1);
  const diff = differenceInterval(wilsonInterval(30, 100), wilsonInterval(40, 100));
  assert.ok(diff.lower < diff.rate && diff.rate < diff.upper);
  assert.throws(() => wilsonInterval(1, 0));
});

test('only recommends human review after a fixed window with sufficient evidence', () => {
  assert.equal(evaluateExperiment(plan, results).decision, 'review_for_rollout');
  assert.equal(evaluateExperiment(plan, { ...results, asOf: plan.startsAt }).decision, 'awaiting_fixed_window');
  assert.equal(evaluateExperiment(plan, { ...results, control: { assigned: 1, completed: 0, guardrailEvents: 0 } }).decision, 'insufficient_sample');
  assert.equal(evaluateExperiment(plan, { ...results, variant: { ...results.variant, assigned: 9000 } }).decision, 'investigate_allocation');
});

test('waits for the full predeclared follow-up before making a rollout decision', () => {
  const withFollowUp = { ...plan, followUpSeconds: 14400 };
  assert.equal(evaluateExperiment(withFollowUp, results).decision, 'awaiting_followup');
  assert.equal(evaluateExperiment(withFollowUp, { ...results, asOf: '2027-01-15T03:59:59Z' }).decision, 'awaiting_followup');
  assert.equal(evaluateExperiment(withFollowUp, { ...results, asOf: '2027-01-15T04:00:00Z' }).decision, 'review_for_rollout');
  const practicePlan = { ...plan, experimentId: 'practice-next-step-v1' };
  const practiceResults = { ...results, experimentId: practicePlan.experimentId };
  assert.equal(evaluateExperiment(practicePlan, practiceResults).decision, 'awaiting_followup');
  assert.throws(() => evaluateExperiment({ ...practicePlan, followUpSeconds: 0 }, practiceResults), /four hours/);
  assert.throws(() => evaluateExperiment({ ...plan, followUpSeconds: null }, results));
  assert.throws(() => evaluateExperiment({ ...plan, followUpSeconds: -1 }, results));
});

test('guardrail harm blocks rollout and absent gain is reported', () => {
  assert.equal(evaluateExperiment(plan, { ...results, variant: { ...results.variant, guardrailEvents: 1000 } }).decision, 'stop_for_guardrail');
  assert.equal(evaluateExperiment(plan, { ...results, variant: { ...results.variant, completed: 2000 } }).decision, 'no_evidence_of_required_gain');
  const output = evaluateExperiment(plan, { ...results, control: { ...results.control, privateId: 'not-output' } });
  assert.equal(JSON.stringify(output).includes('not-output'), false);
});

test('rejects inconsistent counts, identifiers and windows', () => {
  assert.throws(() => evaluateExperiment(plan, { ...results, experimentId: 'other' }));
  assert.throws(() => evaluateExperiment(plan, { ...results, endsAt: plan.startsAt }));
  assert.throws(() => evaluateExperiment(plan, { ...results, control: { ...results.control, completed: 10001 } }));
  assert.throws(() => evaluateExperiment({ ...plan, startsAt: '2027-02-30T00:00:00Z' }, results));
});

test('reports v2 starts against assigned learners and validates observation counts', () => {
  const v2 = { ...plan, experimentId: 'practice-next-step-v2' };
  const data = { ...results, experimentId: v2.experimentId, asOf: '2027-01-15T04:00:00Z',
    control: { ...results.control, exposed: 8000, started: 4000, exposedStarted: 3500 },
    variant: { ...results.variant, exposed: 8500, started: 4500, exposedStarted: 4000 } };
  assert.equal(evaluateExperiment(v2, data).control.startsPerAssigned, 0.4);
  assert.equal(evaluateExperiment(v2, data).control.startsPerExposed, 3500 / 8000);
  assert.throws(() => evaluateExperiment(v2, { ...data, control: { ...data.control, started: 1 } }));
});
