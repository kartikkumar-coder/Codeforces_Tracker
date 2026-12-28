// Estimate monthly contribution using owner-supplied assumptions.
import { pathToFileURL } from 'node:url';

const fields = {
  visitors: [0, 10_000_000],
  'conversion-bps': [0, 10_000],
  'price-cents': [1, 1_000_000],
  'fee-bps': [0, 10_000],
  'fee-cents': [0, 1_000_000],
  'refund-bps': [0, 10_000],
  'infra-cents': [0, 100_000_000],
  'support-minutes-per-sale': [0, 10_000],
  'support-hourly-cents': [0, 1_000_000],
};
const optionalFields = {
  'acquisition-cents-per-visitor': [0, 1_000_000],
  'tax-reserve-bps': [0, 10_000],
};

export function estimateContribution(input) {
  input = { 'acquisition-cents-per-visitor': 0, 'tax-reserve-bps': 0, ...input };
  for (const [key, [min, max]] of Object.entries({ ...fields, ...optionalFields })) {
    if (!Number.isSafeInteger(input[key]) || input[key] < min || input[key] > max) {
      throw new Error(key + ' must be an integer between ' + min + ' and ' + max);
    }
  }
  const sales = input.visitors * input['conversion-bps'] / 10_000;
  const gross = sales * input['price-cents'];
  const refunds = gross * input['refund-bps'] / 10_000;
  // Assume fees on every original sale are retained after a refund.
  const fees = gross * input['fee-bps'] / 10_000 + sales * input['fee-cents'];
  const support = sales * input['support-minutes-per-sale'] / 60 * input['support-hourly-cents'];
  const taxReserve = (gross - refunds) * input['tax-reserve-bps'] / 10_000;
  const acquisition = input.visitors * input['acquisition-cents-per-visitor'];
  const unitContribution = input['price-cents'] * (
    (1 - input['refund-bps'] / 10_000) * (1 - input['tax-reserve-bps'] / 10_000) - input['fee-bps'] / 10_000
  ) - input['fee-cents'] - input['support-minutes-per-sale'] / 60 * input['support-hourly-cents'];
  const perVisitor = input['conversion-bps'] / 10_000 * unitContribution - input['acquisition-cents-per-visitor'];
  const variableContribution = gross - refunds - fees - support - taxReserve - acquisition;
  return {
    expectedSales: sales, grossCents: gross, refundCents: refunds, feeCents: fees,
    supportCents: support, acquisitionCents: acquisition, taxReserveCents: taxReserve,
    infrastructureCents: input['infra-cents'],
    contributionCents: variableContribution - input['infra-cents'],
    breakEvenVisitors: perVisitor > 0 ? Math.ceil(input['infra-cents'] / perVisitor) : null,
  };
}

function main(args) {
  if (args.includes('--help') || !args.length) {
    console.log('Usage: node scripts/unit-economics.mjs ' +
      Object.keys(fields).map(key => '--' + key + ' <integer>').join(' ') + ' [--json]');
    console.log('Optional: ' + Object.keys(optionalFields).map(key => '--' + key + ' <integer>').join(' '));
    console.log('Amounts are USD cents. Basis points are 1/100 of a percent. All inputs are monthly.');
    return;
  }
  const input = {};
  let json = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') { json = true; continue; }
    const key = args[i].startsWith('--') ? args[i].slice(2) : '';
    if (!Object.hasOwn({ ...fields, ...optionalFields }, key) || Object.hasOwn(input, key) || !/^\d+$/.test(args[i + 1] ?? '')) {
      throw new Error('Unknown, duplicate or missing argument near ' + args[i]);
    }
    input[key] = Number(args[++i]);
  }
  const result = estimateContribution(input);
  if (json) { console.log(JSON.stringify(result, null, 2)); return; }
  const usd = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
  console.log('Expected monthly sales: ' + result.expectedSales.toFixed(2));
  for (const [label, key] of [
    ['Gross receipts', 'grossCents'], ['Refunds', 'refundCents'], ['Payment fees', 'feeCents'],
    ['Support time cost', 'supportCents'], ['Acquisition', 'acquisitionCents'], ['Tax reserve', 'taxReserveCents'],
    ['Infrastructure', 'infrastructureCents'], ['Contribution after reserve', 'contributionCents'],
  ]) console.log(label + ': ' + usd(result[key]));
  console.log('Break-even visitors: ' + (result.breakEvenVisitors ?? 'No positive contribution per visitor'));
  console.log('Estimates only. The tax reserve is an assumption, not a tax calculation. Other costs may apply.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
