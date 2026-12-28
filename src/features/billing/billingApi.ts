import { cfApi } from '@/shared/api/api';

export interface ReportOffer {
  available: boolean;
  amountUsdCents: number | null;
  testMode: boolean;
}

export interface ReportStatus {
  entitled: boolean;
  reviewRequired: boolean;
  pending: boolean;
  profiles: string[];
  moreProfiles: boolean;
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
  async checkout(account: string, signal: AbortSignal) {
    return (await cfApi.client.post<{ url: string }>('/billing/checkout', {}, options(account, signal))).data.url;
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
