import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { dailyWorkerErrors, databaseId, encryptReport, readUsage, usageWindow } from './read-cloudflare-usage.mjs';
import { decryptReport } from './request-cloudflare-usage.mjs';
import { readOutcomeDiagnostics, routeCategory, summarizeOutcomes } from './cloudflare-outcome-diagnostics.mjs';

const account = 'a'.repeat(32), database = '00000000-0000-0000-0000-000000000001';

test('uses seven complete UTC days and selects only the DB binding', () => {
  assert.deepEqual(usageWindow(new Date('2026-12-30T15:30:00Z')), {
    start: '2026-12-23T00:00:00.000Z', end: '2026-12-29T23:59:59.999Z', startDate: '2026-12-23', endDate: '2026-12-29',
  });
  assert.equal(databaseId(`[[d1_databases]]\nbinding = "DB"\ndatabase_id = "${database}"\n[other]\n`), database);
  assert.throws(() => databaseId('[[d1_databases]]\nbinding = "OTHER"'));
});

test('queries only scoped aggregates and distinguishes missing or invalid data', async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push([url, JSON.parse(options.body), options]);
    if (url.endsWith('/telemetry/query')) return { ok: false, status: 403 };
    const field = JSON.parse(options.body).query.includes('workersInvocationsAdaptive')
      ? { workersInvocationsAdaptive: [{ sum: { requests: 7, errors: 1, subrequests: 4 }, dimensions: { status: 'exception' } }] }
      : { d1AnalyticsAdaptiveGroups: [{ sum: { rowsRead: 20, rowsWritten: 3 } }] };
    return { ok: true, json: async () => ({ data: { viewer: { accounts: [field] } } }) };
  };
  const result = await readUsage({ account, database, token: 'fixture', fetcher });
  assert.deepEqual(result.worker, { status: 'observed', requests: 7, errors: 1, subrequests: 4,
    byStatus: [{ status: 'exception', requests: 7, errors: 1 }] });
  assert.deepEqual(result.d1, { status: 'observed', rowsRead: 20, rowsWritten: 3 });
  assert.deepEqual(result.diagnostics, { status: 'http_403' });
  assert.equal(calls.length, 10);
  assert.equal(result.daily.length, 7);
  assert.deepEqual(result.daily[0], { date: result.window.start.slice(0, 10), status: 'observed', errors: 1,
    byStatus: [{ status: 'exception', requests: 7, errors: 1 }] });
  assert.ok(calls.every(([url, , options]) => url.startsWith('https://api.cloudflare.com/client/v4/') && options.redirect === 'error'));
  assert.equal(calls[0][1].variables.script, 'cf-tracker');
  assert.equal(calls[1][1].variables.database, database);
  const missing = await readUsage({ account, database, token: 'fixture', fetcher: async () => ({ ok: false, status: 403 }) });
  assert.deepEqual(missing.worker, { status: 'http_403' });
  assert.deepEqual(missing.d1, { status: 'http_403' });
  const invalid = await readUsage({ account, database, token: 'fixture', fetcher: async () => ({
    ok: true, json: async () => ({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [{ sum: { requests: -1 } }] }] } } }),
  }) });
  assert.equal(invalid.worker.status, 'invalid_data');
  assert.equal(invalid.d1.status, 'no_data');
  await assert.rejects(readUsage({ account: '', database, token: 'fixture', fetcher }));
});

test('daily metrics preserve unavailable days and use nonoverlapping UTC windows', async () => {
  const windows = [];
  const days = await dailyWorkerErrors({ account, token: 'fixture', start: '2026-12-23T00:00:00Z',
    fetcher: async (_, options) => {
      windows.push(JSON.parse(options.body).variables);
      return { ok: false, status: 403 };
    } });
  assert.equal(days.length, 7);
  assert.ok(days.every(day => day.status === 'http_403'));
  assert.equal(windows[0].end, '2026-12-23T23:59:59.999Z');
  assert.equal(windows[1].start, '2026-12-24T00:00:00.000Z');
  assert.equal(windows[6].end, '2026-12-29T23:59:59.999Z');
});

test('outcome diagnostics retain only fixed categories and scoped requests', async () => {
  const events = [
    { $workers: { scriptName: 'cf-tracker', outcome: 'exceededCpu', event: { request: { url: 'https://example.test/api/auth/private-id?token=secret' } } }, $metadata: { error: 'TypeError: secret' } },
    { $workers: { scriptName: 'other', outcome: 'exception' }, $metadata: { error: 'private' } },
    { $workers: { scriptName: 'cf-tracker', outcome: 'exception', eventType: 'scheduled' } },
  ];
  assert.equal(routeCategory(events[0]), 'api_auth');
  assert.deepEqual(summarizeOutcomes(events), [
    { outcome: 'exceededCpu', route: 'api_auth', error: 'TypeError', records: 1 },
    { outcome: 'exception', route: 'scheduled', error: 'unclassified', records: 1 },
  ]);
  const result = await readOutcomeDiagnostics({ account, token: 'fixture', start: '2026-12-23', end: '2026-12-29',
    fetcher: async (url, options) => {
      const body = JSON.parse(options.body);
      assert.ok(url.includes(`/accounts/${account}/workers/observability/telemetry/query`));
      assert.equal(body.parameters.filters[0].value, 'cf-tracker');
      return { ok: true, json: async () => ({ success: true, result: { events: { events, count: 3 } } }) };
    } });
  assert.equal(result.status, 'observed_records');
  assert.doesNotMatch(JSON.stringify(result), /secret|private-id|example\.test/);
  const truncated = await readOutcomeDiagnostics({ account, token: 'fixture', start: '2026-12-23', end: '2026-12-29',
    fetcher: async () => ({ ok: true, json: async () => ({ success: true, result: { events: { events, count: 1000 } } }) }) });
  assert.equal(truncated.status, 'possibly_truncated');
});

test('encrypts the report for the recipient and rejects weak keys or tampering', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  const der = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const report = { worker: { requests: 12345 } };
  const encoded = encryptReport(report, der);
  assert.deepEqual(decryptReport(encoded, privateKey), report);
  const envelope = JSON.parse(Buffer.from(encoded, 'base64'));
  envelope.tag = Buffer.alloc(16).toString('base64');
  assert.throws(() => decryptReport(Buffer.from(JSON.stringify(envelope)).toString('base64'), privateKey));
  const weak = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  assert.throws(() => encryptReport(report, weak));
});
