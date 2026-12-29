// Evaluate a fixed-horizon, equally randomized experiment from aggregate counts.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const Z = 1.959963984540054;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function timestamp(value, name) {
  check(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value), `${name} must be a UTC timestamp with seconds.`);
  const time = Date.parse(value);
  check(Number.isFinite(time) && new Date(time).toISOString().replace('.000Z', 'Z') === value, `${name} is invalid.`);
  return time;
}

function integer(value, min, max, name) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, `${name} must be an integer from ${min} to ${max}.`);
}

export function wilsonInterval(successes, total) {
  integer(total, 1, Number.MAX_SAFE_INTEGER, 'total');
  integer(successes, 0, total, 'successes');
  const p = successes / total;
  const z2 = Z * Z;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const radius = Z * Math.sqrt(p * (1 - p) / total + z2 / (4 * total * total)) / denominator;
  return { rate: p, lower: successes === 0 ? 0 : Math.max(0, center - radius),
    upper: successes === total ? 1 : Math.min(1, center + radius) };
}

export function differenceInterval(control, variant) {
  const rate = variant.rate - control.rate;
  return {
    rate,
    lower: Math.max(-1, rate - Math.hypot(variant.rate - variant.lower, control.upper - control.rate)),
    upper: Math.min(1, rate + Math.hypot(variant.upper - variant.rate, control.rate - control.lower)),
  };
}

export function evaluateExperiment(plan, results) {
  check(plan && results && typeof plan === 'object' && typeof results === 'object', 'Plan and results are required.');
  check(typeof plan.experimentId === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(plan.experimentId), 'Invalid experiment ID.');
  check(results.experimentId === plan.experimentId, 'Experiment IDs do not match.');
  for (const name of ['primaryMetric', 'guardrailMetric']) {
    check(typeof plan[name] === 'string' && plan[name].trim().length > 0 && plan[name].length <= 200, `Invalid ${name}.`);
  }
  const start = timestamp(plan.startsAt, 'startsAt');
  const end = timestamp(plan.endsAt, 'endsAt');
  const asOf = timestamp(results.asOf, 'asOf');
  check(end > start && asOf >= start, 'Invalid experiment window.');
  const followUpSeconds = Object.hasOwn(plan, 'followUpSeconds') ? plan.followUpSeconds
    : ['practice-next-step-v1', 'practice-next-step-v2'].includes(plan.experimentId) ? 14400 : 0;
  integer(followUpSeconds, 0, 365 * 86400, 'followUpSeconds');
  if (['practice-next-step-v1', 'practice-next-step-v2'].includes(plan.experimentId)) {
    check(followUpSeconds === 14400, 'Practice guidance requires four hours of follow-up.');
  }
  check(results.startsAt === plan.startsAt && results.endsAt === plan.endsAt, 'Reporting windows do not match the plan.');
  integer(plan.minimumPerArm, 1, Number.MAX_SAFE_INTEGER, 'minimumPerArm');
  integer(plan.minimumImprovementBps, 0, 10000, 'minimumImprovementBps');
  integer(plan.maximumGuardrailIncreaseBps, 0, 10000, 'maximumGuardrailIncreaseBps');
  for (const arm of ['control', 'variant']) {
    const data = results[arm];
    check(data && typeof data === 'object', `Missing ${arm} counts.`);
    integer(data.assigned, 0, 1_000_000_000, `${arm}.assigned`);
    integer(data.completed, 0, data.assigned, `${arm}.completed`);
    integer(data.guardrailEvents, 0, data.assigned, `${arm}.guardrailEvents`);
    if (plan.experimentId === 'practice-next-step-v2') {
      integer(data.exposed, 0, data.assigned, `${arm}.exposed`);
      integer(data.started, data.completed, data.assigned, `${arm}.started`);
      integer(data.exposedStarted, Math.max(0, data.exposed + data.started - data.assigned),
        Math.min(data.exposed, data.started), `${arm}.exposedStarted`);
    }
  }
  const counts = ({ assigned, completed, guardrailEvents }) => ({ assigned, completed, guardrailEvents });
  const describe = data => plan.experimentId === 'practice-next-step-v2'
    ? { ...counts(data), exposed: data.exposed, started: data.started, exposedStarted: data.exposedStarted,
      startsPerAssigned: data.assigned ? data.started / data.assigned : null,
      startsPerExposed: data.exposed ? data.exposedStarted / data.exposed : null }
    : counts(data);
  const base = { experimentId: plan.experimentId, control: describe(results.control), variant: describe(results.variant) };
  if (asOf < end) return { ...base, decision: 'awaiting_fixed_window' };
  if (asOf < end + followUpSeconds * 1000) return { ...base, decision: 'awaiting_followup' };
  const a = results.control.assigned;
  const b = results.variant.assigned;
  if (a < plan.minimumPerArm || b < plan.minimumPerArm) return { ...base, decision: 'insufficient_sample' };
  // Equal random allocation, one degree of freedom, p < 0.001 threshold.
  const allocationChiSquare = (a - b) ** 2 / (a + b);
  if (allocationChiSquare > 10.8276) return { ...base, allocationChiSquare, decision: 'investigate_allocation' };
  const primary = differenceInterval(wilsonInterval(results.control.completed, a), wilsonInterval(results.variant.completed, b));
  const guardrail = differenceInterval(wilsonInterval(results.control.guardrailEvents, a), wilsonInterval(results.variant.guardrailEvents, b));
  const maxHarm = plan.maximumGuardrailIncreaseBps / 10000;
  const minGain = plan.minimumImprovementBps / 10000;
  const decision = guardrail.lower > maxHarm ? 'stop_for_guardrail'
    : primary.lower > minGain && guardrail.upper <= maxHarm ? 'review_for_rollout'
      : primary.upper <= minGain ? 'no_evidence_of_required_gain' : 'inconclusive';
  return { ...base, allocationChiSquare, primary, guardrail, decision };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [planPath, resultsPath, ...extra] = process.argv.slice(2);
    check(planPath && resultsPath && !extra.length, 'Usage: node scripts/evaluate-experiment.mjs PLAN.json RESULTS.json');
    const [plan, results] = await Promise.all([planPath, resultsPath].map(async path => JSON.parse(await readFile(path, 'utf8'))));
    console.log(JSON.stringify(evaluateExperiment(plan, results), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
