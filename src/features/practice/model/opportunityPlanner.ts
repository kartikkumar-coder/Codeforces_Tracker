import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

export const OPPORTUNITY_STEPS = ['rules', 'eligibility', 'preparation', 'submission'] as const;
export type OpportunityStep = typeof OPPORTUNITY_STEPS[number];
export const PRIZE_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'] as const;
export type PrizeCurrency = typeof PRIZE_CURRENCIES[number];

export interface Opportunity {
  id: string;
  revision: number;
  title: string;
  url: string;
  deadline: string;
  topicId?: string | null;
  steps: OpportunityStep[];
  receipt: { currency: PrizeCurrency; minorUnits: number } | null;
}

export interface OpportunityStore { version: 1; opportunities: Opportunity[] }
export const emptyOpportunityStore = (): OpportunityStore => ({ version: 1, opportunities: [] });
export const opportunityStorageKey = (account: string | null, handle: string) =>
  'cf-tracker-opportunities-v1:' + encodeURIComponent(account ?? 'guest') + ':' + encodeURIComponent(handle.toLowerCase());

/** Accept only organizer domains listed in the directory. Never follow a pasted URL in code. */
export function opportunityUrl(value: string): string | null {
  if (value.length > 1000 || [...value].some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const allowed = ['codeforces.com', 'devpost.com', 'icpc.global']
      .some(domain => host === domain || host.endsWith('.' + domain));
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowed) return null;
    return url.href;
  } catch { return null; }
}

export function validDeadline(value: string): boolean {
  if (value === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-31') return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Store two-decimal currencies as integer minor units. Reject exponents and rounding. */
export function parsePrizeAmount(value: string): number | null {
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return amount > 0 ? amount : null;
}

export function formatPrizeAmount(minorUnits: number): string {
  return `${Math.floor(minorUnits / 100)}.${String(minorUnits % 100).padStart(2, '0')}`;
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

/** Refuse malformed storage so a later edit cannot overwrite an unreadable plan. */
export function parseOpportunityStore(value: unknown): OpportunityStore | null {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.opportunities) || value.opportunities.length > 20) return null;
  const ids = new Set<string>();
  const urls = new Set<string>();
  for (const item of value.opportunities as unknown[]) {
    if (!record(item) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id)
      || !integer(item.revision, 0, Number.MAX_SAFE_INTEGER) || typeof item.title !== 'string'
      || !item.title.trim() || item.title.length > 120 || typeof item.url !== 'string' || opportunityUrl(item.url) !== item.url || urls.has(item.url)
      || typeof item.deadline !== 'string' || !validDeadline(item.deadline)
      || !(item.topicId === undefined || item.topicId === null || PRACTICE_TOPICS.some(topic => topic.id === item.topicId))
      || !Array.isArray(item.steps)
      || new Set(item.steps).size !== item.steps.length || item.steps.some(step => !OPPORTUNITY_STEPS.some(s => s === step))) return null;
    if (item.receipt !== null) {
      const receipt = item.receipt;
      if (!record(receipt) || !PRIZE_CURRENCIES.some(c => c === receipt.currency)
        || !integer(receipt.minorUnits, 1, 99_999_999_999) || !item.steps.includes('submission')) return null;
    }
    ids.add(item.id);
    urls.add(item.url);
  }
  return value as unknown as OpportunityStore;
}

export function createOpportunity(id: string, title: string, url: string, deadline: string, topicId: string | null = null): Opportunity | null {
  const normalized = opportunityUrl(url.trim());
  const item: Opportunity = { id, revision: 0, title: title.trim(), url: normalized ?? '', deadline, topicId, steps: [], receipt: null };
  return normalized && parseOpportunityStore({ version: 1, opportunities: [item] }) ? item : null;
}
