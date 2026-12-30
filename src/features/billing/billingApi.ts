import { cfApi } from '@/shared/api/api';

export interface ReportOffer {
  available: boolean;
  amountUsdCents: number | null;
  testMode: boolean;
  termsUrl?: string;
  refundPolicyUrl?: string;
}

export interface ReportStatus {
  entitled: boolean;
  reviewRequired: boolean;
  pending: boolean;
  profiles: string[];
  moreProfiles: boolean;
}

export interface ReportWeekPreview {
  topicId: string;
  stage: string;
  focus: string;
  exercise: string;
  check: string;
  reason: string;
  study: number;
  review: number;
  practice: number;
}

export interface ReportPreview {
  eligible: boolean;
  topics: number;
  focusTopics: string[];
  dueReviews: number;
  recentReviews: number;
  unresolvedEntries: number;
  firstWeek: ReportWeekPreview | null;
}

export interface CheckoutTerms {
  amountUsdCents: number;
  testMode: boolean;
  handle: string;
  termsUrl: string;
  refundPolicyUrl: string;
}

function options(account: string, signal: AbortSignal) {
  return { headers: { 'X-Billing-Account': account }, signal };
}

export const billingApi = {
  async offer(signal: AbortSignal) {
    return (await cfApi.client.get<ReportOffer>('/billing/offer', { signal })).data;
  },
  async status(account: string, signal: AbortSignal) {
    return (await cfApi.client.get<ReportStatus>('/billing/status', options(account, signal))).data;
  },
  async preview(account: string, handle: string, signal: AbortSignal) {
    return (await cfApi.client.get<ReportPreview>(
      '/billing/readiness/' + encodeURIComponent(handle), options(account, signal)
    )).data;
  },
  async checkout(account: string, terms: CheckoutTerms, signal: AbortSignal) {
    return (await cfApi.client.post<{ url: string }>('/billing/checkout', terms, options(account, signal))).data.url;
  },
  async confirm(account: string, signal: AbortSignal) {
    return (await cfApi.client.post<{ entitled: boolean }>('/billing/confirm', {}, options(account, signal))).data;
  },
  async report(account: string, handle: string, signal: AbortSignal) {
    return (await cfApi.client.get<string>(
      '/billing/reports/' + encodeURIComponent(handle), { ...options(account, signal), responseType: 'text' }
    )).data;
  },
  async calendar(account: string, handle: string, signal: AbortSignal) {
    return (await cfApi.client.get<string>(
      '/billing/reports/' + encodeURIComponent(handle) + '/calendar', { ...options(account, signal), responseType: 'text' }
    )).data;
  },
};

export function isHostedCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com'
      && !url.username && !url.password && !url.port && url.pathname.startsWith('/');
  } catch {
    return false;
  }
}

/** Policy links are supplied by the operator and must never execute script. */
export function isPublicPolicyUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048
    || Array.from(value).some(char => char === '\\' || char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return false;
  try {
    const url = new URL(value);
    const labels = url.hostname.split('.');
    const suffix = labels[labels.length - 1];
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && labels.length >= 2
      && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
      && /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(suffix)
      && !['localhost', 'local', 'internal', 'invalid', 'test', 'example'].includes(suffix);
  } catch { return false; }
}
