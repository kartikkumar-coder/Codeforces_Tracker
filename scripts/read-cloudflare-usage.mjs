// Read fixed, aggregate Cloudflare usage metrics. Encrypt output for public CI logs.
import { createCipheriv, createPublicKey, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readOutcomeDiagnostics } from './cloudflare-outcome-diagnostics.mjs';

const WORKER_QUERY = `query Usage($account: string!, $start: string!, $end: string!, $script: string!) {
  viewer { accounts(filter: { accountTag: $account }) {
    workersInvocationsAdaptive(limit: 1000, filter: { scriptName: $script, datetime_geq: $start, datetime_leq: $end }) {
      sum { requests errors subrequests }
      dimensions { status }
    }
  } }
}`;
const D1_QUERY = `query Usage($account: string!, $start: Date!, $end: Date!, $database: string!) {
  viewer { accounts(filter: { accountTag: $account }) {
    d1AnalyticsAdaptiveGroups(limit: 1000, filter: { databaseId: $database, date_geq: $start, date_leq: $end }) {
      sum { rowsRead rowsWritten }
    }
  } }
}`;

export function usageWindow(now = new Date()) {
  const endExclusive = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = new Date(endExclusive - 7 * 86400000).toISOString();
  const end = new Date(endExclusive - 1).toISOString();
  return { start, end, startDate: start.slice(0, 10), endDate: end.slice(0, 10) };
}

export function databaseId(config) {
  const bindings = [...config.matchAll(/\[\[d1_databases\]\]([\s\S]*?)(?=\n\[|$)/g)];
  const matches = bindings.filter(([, block]) => /^\s*binding\s*=\s*"DB"\s*$/m.test(block));
  const id = matches.length === 1 && matches[0][1].match(/^\s*database_id\s*=\s*"([a-f0-9-]{36})"\s*$/m)?.[1];
  if (!id || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) throw new Error('Invalid DB binding');
  return id;
}

async function aggregate(query, variables, field, keys, token, fetcher, groupStatus = false) {
  try {
    const response = await fetcher('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) return { status: `http_${response.status}` };
    const data = await response.json();
    if (data.errors?.length) return { status: 'graphql_error' };
    const rows = data.data?.viewer?.accounts?.[0]?.[field];
    if (!Array.isArray(rows) || !rows.length) return { status: 'no_data' };
    if (rows.length >= 1000) return { status: 'possibly_truncated' };
    const result = {};
    for (const key of keys) {
      if (!rows.every(row => Number.isSafeInteger(row?.sum?.[key]) && row.sum[key] >= 0)) return { status: 'invalid_data' };
      const total = rows.reduce((sum, row) => sum + row.sum[key], 0);
      if (!Number.isSafeInteger(total)) return { status: 'invalid_data' };
      result[key] = total;
    }
    if (groupStatus) {
      if (rows.length > 32 || !rows.every(row => typeof row?.dimensions?.status === 'string'
        && /^[a-zA-Z0-9_-]{1,40}$/.test(row.dimensions.status))) return { status: 'invalid_data' };
      result.byStatus = rows.map(row => ({ status: row.dimensions.status, requests: row.sum.requests, errors: row.sum.errors }));
    }
    return { status: 'observed', ...result };
  } catch { return { status: 'request_failed' }; }
}

export async function readUsage({ account, token, database, now = new Date(), fetcher = fetch }) {
  if (!/^[a-f0-9]{32}$/i.test(account ?? '') || !token || !/^[a-f0-9-]{36}$/.test(database ?? '')) {
    throw new Error('Missing or invalid configuration');
  }
  const window = usageWindow(now);
  const [worker, d1] = await Promise.all([
    aggregate(WORKER_QUERY, { account, start: window.start, end: window.end, script: 'cf-tracker' },
      'workersInvocationsAdaptive', ['requests', 'errors', 'subrequests'], token, fetcher, true),
    aggregate(D1_QUERY, { account, start: window.startDate, end: window.endDate, database },
      'd1AnalyticsAdaptiveGroups', ['rowsRead', 'rowsWritten'], token, fetcher),
  ]);
  const diagnostics = worker.status === 'observed' && worker.errors > 0
    ? await readOutcomeDiagnostics({ account, token, start: window.start, end: window.end, fetcher })
    : { status: 'not_requested' };
  const daily = worker.status === 'observed' && worker.errors > 0
    ? await dailyWorkerErrors({ account, token, start: window.start, fetcher }) : [];
  return { window: { start: window.start, end: window.end }, worker, d1, diagnostics, daily };
}

export async function dailyWorkerErrors({ account, token, start, fetcher = fetch }) {
  const first = Date.parse(start);
  if (!Number.isFinite(first)) throw new Error('Invalid window');
  return Promise.all(Array.from({ length: 7 }, async (_, index) => {
    const day = first + index * 86400000;
    const start = new Date(day).toISOString(), end = new Date(day + 86400000 - 1).toISOString();
    const result = await aggregate(WORKER_QUERY, { account, start, end, script: 'cf-tracker' },
      'workersInvocationsAdaptive', ['requests', 'errors', 'subrequests'], token, fetcher, true);
    return result.status === 'observed'
      ? { date: start.slice(0, 10), status: 'observed', errors: result.errors,
          byStatus: result.byStatus.filter(row => row.errors > 0) }
      : { date: start.slice(0, 10), status: result.status };
  }));
}

export function encryptReport(report, publicKeyDer) {
  const key = createPublicKey({ key: Buffer.from(publicKeyDer, 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 3072) throw new Error('Invalid recipient');
  const secret = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(report), 'utf8'), cipher.final()]);
  const wrapped = publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, secret);
  return Buffer.from(JSON.stringify({ key: wrapped.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), data: ciphertext.toString('base64') })).toString('base64');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    // Validate the recipient before contacting Cloudflare.
    const recipient = process.env.USAGE_RECIPIENT_KEY ?? '';
    encryptReport({}, recipient);
    const database = databaseId(readFileSync('wrangler.toml', 'utf8'));
    const report = await readUsage({ account: process.env.CLOUDFLARE_ACCOUNT_ID,
      token: process.env.CLOUDFLARE_API_TOKEN, database });
    console.log('USAGE_ENCRYPTED:' + encryptReport(report, recipient));
  } catch {
    console.error('Usage report could not be prepared. Check configuration and recipient.');
    process.exitCode = 1;
  }
}
