// Calculate service costs from owner-supplied, aggregate monthly inputs.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const usageFields = ['requests', 'rowsRead', 'rowsWritten', 'storageGbMonths', 'supportMinutes'];
const rateFields = ['requestCentsPerMillion', 'readCentsPerMillion', 'writeCentsPerMillion',
  'storageCentsPerGbMonth', 'supportCentsPerHour', 'fixedCents'];

function checkFields(value, fields, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !fields.includes(key))) throw new Error('Invalid ' + name);
  for (const key of fields) {
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0 || value[key] > 1e12) {
      throw new Error(name + '.' + key + ' must be a nonnegative finite number up to 1e12');
    }
  }
}

export function calculateLearnerCosts(input) {
  const keys = ['period', 'basis', 'learnerDefinition', 'activeLearners', 'usage', 'rates'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !keys.includes(key))) {
    throw new Error('Invalid cost input');
  }
  if (typeof input.period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period) ||
      !['observed-usage', 'scenario'].includes(input.basis) ||
      !['signed-in-practice', 'consented-unique', 'external-aggregate'].includes(input.learnerDefinition) ||
      !Number.isSafeInteger(input.activeLearners) || input.activeLearners < 0 || input.activeLearners > 1e12) {
    throw new Error('Invalid period, basis, learner definition or active learner count');
  }
  checkFields(input.usage, usageFields, 'usage');
  checkFields(input.rates, rateFields, 'rates');
  const u = input.usage, r = input.rates;
  const costsCents = {
    requests: u.requests / 1e6 * r.requestCentsPerMillion,
    databaseReads: u.rowsRead / 1e6 * r.readCentsPerMillion,
    databaseWrites: u.rowsWritten / 1e6 * r.writeCentsPerMillion,
    storage: u.storageGbMonths * r.storageCentsPerGbMonth,
    support: u.supportMinutes / 60 * r.supportCentsPerHour,
    fixed: r.fixedCents,
  };
  const totalCents = Object.values(costsCents).reduce((sum, value) => sum + value, 0);
  return { period: input.period, basis: input.basis, learnerDefinition: input.learnerDefinition,
    activeLearners: input.activeLearners, currency: 'USD', costsCents, totalCents,
    centsPerActiveLearner: input.activeLearners ? totalCents / input.activeLearners : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3 || process.argv[2] === '--help') {
      console.log('Usage: node scripts/learner-service-costs.mjs PATH_TO_AGGREGATE_JSON');
      if (process.argv[2] !== '--help') process.exitCode = 1;
    } else {
      console.log(JSON.stringify(calculateLearnerCosts(JSON.parse(await readFile(process.argv[2], 'utf8'))), null, 2));
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
