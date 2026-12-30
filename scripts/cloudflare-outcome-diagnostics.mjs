// Only fixed categories leave the runner. Never return URLs, IDs or error messages.
const OUTCOMES = ['exceededCpu', 'exceededMemory', 'exception'];
const LIMIT = 200;
const ROUTES = ['auth', 'general', 'user', 'notifications', 'peer-study', 'billing', 'support'];
const ERRORS = ['TypeError', 'ValueError', 'RuntimeError', 'MemoryError', 'KeyError', 'TimeoutError', 'ImportError'];

export function routeCategory(record) {
  if (record?.$workers?.eventType === 'scheduled') return 'scheduled';
  const raw = record?.$workers?.event?.request?.url ?? record?.$metadata?.url;
  if (typeof raw !== 'string') return 'unknown';
  try {
    const path = new URL(raw).pathname;
    if (path.startsWith('/solve/')) return 'solve';
    if (path === '/api' || path.startsWith('/api/')) {
      const section = path.split('/')[2];
      return ROUTES.includes(section) ? `api_${section}` : 'api_other';
    }
    return 'other';
  } catch { return 'unknown'; }
}

export function summarizeOutcomes(events) {
  const groups = new Map();
  for (const event of events) {
    const worker = event?.$workers;
    if (worker?.scriptName !== 'cf-tracker' || !OUTCOMES.includes(worker.outcome)) continue;
    const route = routeCategory(event);
    const message = typeof event?.$metadata?.error === 'string' ? event.$metadata.error : '';
    const error = ERRORS.find(name => new RegExp(`\\b${name}\\b`).test(message)) ?? 'unclassified';
    const key = `${worker.outcome}:${route}:${error}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, records]) => {
    const [outcome, route, error] = key.split(':');
    return { outcome, route, error, records };
  });
}

export async function readOutcomeDiagnostics({ account, token, start, end, fetcher = fetch }) {
  if (!/^[a-f0-9]{32}$/i.test(account ?? '') || !token) return { status: 'invalid_configuration' };
  try {
    const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/observability/telemetry/query`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryId: 'cf-tracker-outcome-diagnostics', dry: true, view: 'events', limit: LIMIT,
        timeframe: { from: Date.parse(start), to: Date.parse(end) }, parameters: {
          datasets: ['cloudflare-workers'], filterCombination: 'and', filters: [
            { key: '$workers.scriptName', operation: 'eq', type: 'string', value: 'cf-tracker' },
            { kind: 'group', filterCombination: 'or', filters: OUTCOMES.map(value =>
              ({ key: '$workers.outcome', operation: 'eq', type: 'string', value })) },
          ],
        } }),
    });
    if (!response.ok) return { status: `http_${response.status}` };
    const data = await response.json();
    const result = data?.result?.events;
    if (!data?.success || !Array.isArray(result?.events)) return { status: 'invalid_response' };
    const groups = summarizeOutcomes(result.events);
    const truncated = result.events.length >= LIMIT || (typeof result.count === 'number' && result.count > result.events.length);
    return { status: truncated ? 'possibly_truncated' : groups.length ? 'observed_records' : 'no_matching_records', groups };
  } catch { return { status: 'request_failed' }; }
}
