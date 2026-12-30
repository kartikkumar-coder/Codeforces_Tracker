import { cfApi } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';

export const SUPPORT_CATEGORIES = ['account', 'practice', 'payment', 'other'] as const;
export type SupportCategory = typeof SUPPORT_CATEGORIES[number];
export interface SupportSummary {
  id: string;
  accountId?: string;
  needsReply?: boolean;
  category: SupportCategory;
  subject: string;
  status: 'open' | 'closed';
  revision: number;
  updatedAt: number;
}
export interface SupportDetail extends SupportSummary {
  messages: { id: string; author: 'user' | 'support'; message: string; createdAt: number }[];
}
export interface WorkflowStatus {
  workflow: 'operational' | 'availability';
  outcome: 'fresh' | 'overdue' | 'unavailable';
  scheduledAt: number | null;
  maxAgeSeconds: number;
}
export interface WorkflowIncident {
  workflow: WorkflowStatus['workflow'];
  startedAt: number;
  initialOutcome: 'overdue' | 'unavailable';
  recoveredAt: number | null;
}
export interface WorkflowStatusResponse {
  workflows: WorkflowStatus[];
  incidents: WorkflowIncident[];
}

const base = (admin: boolean) => admin ? '/support/admin/conversations' : '/support/conversations';
const options = (account: string, signal: AbortSignal) => ({ headers: { 'X-Support-Account': account }, signal });
const item = (admin: boolean, id: string) => base(admin) + '/' + encodeURIComponent(id);

export const supportApi = {
  async workflowStatus(account: string, signal: AbortSignal) {
    const { data } = await cfApi.client.get<WorkflowStatusResponse>('/support/admin/workflow-status', options(account, signal));
    return { workflows: data.workflows, incidents: data.incidents ?? [] };
  },
  async list(account: string, admin: boolean, signal: AbortSignal, offset = 0, needsReply?: boolean) {
    const params = admin ? { ...(offset > 0 ? { offset } : {}), ...(needsReply !== undefined ? { needs_reply: needsReply } : {}) } : {};
    return (await cfApi.client.get<{ conversations: SupportSummary[] }>(base(admin), {
      ...options(account, signal), ...(Object.keys(params).length ? { params } : {}),
    })).data.conversations;
  },
  async detail(account: string, admin: boolean, id: string, signal: AbortSignal) {
    return (await cfApi.client.get<SupportDetail>(item(admin, id), options(account, signal))).data;
  },
  async create(account: string, body: { requestId: string; category: SupportCategory; subject: string; message: string }, signal: AbortSignal) {
    return (await cfApi.client.post<SupportDetail>(base(false), body, options(account, signal))).data;
  },
  async reply(account: string, admin: boolean, id: string, body: { requestId: string; message: string; revision: number }, signal: AbortSignal) {
    return (await cfApi.client.post<SupportDetail>(item(admin, id) + '/messages', body, options(account, signal))).data;
  },
  async close(account: string, admin: boolean, id: string, revision: number, signal: AbortSignal) {
    return (await cfApi.client.post<SupportDetail>(item(admin, id) + '/close', { revision }, options(account, signal))).data;
  },
};

export function isSupportConflict(error: unknown): boolean {
  return toApiError(error).status === 409;
}

/** A rejected request can be edited safely. Transport and server failures remain uncertain. */
export function supportRejection(error: unknown): string | null {
  switch (toApiError(error).status) {
    case 400:
    case 422: return 'Check the subject and message and try again.';
    case 403: return 'This account cannot perform that action. Check your sign-in and access.';
    case 404: return 'This conversation is no longer available. Refresh the list and check again.';
    case 412: return 'The signed-in account changed. Sign out and sign in again before retrying.';
    case 429: return 'A support limit was reached. Check your open conversations or try again later.';
    default: return null;
  }
}

export function supportRequestId(): string {
  // Browsers without randomUUID can still generate a cryptographically random UUID.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
