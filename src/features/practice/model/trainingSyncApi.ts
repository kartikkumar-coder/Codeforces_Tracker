import { cfApi } from '@/shared/api/api';

export interface TrainingRemote {
  state: unknown | null;
  revision: number;
}

function parseResponse(value: unknown): TrainingRemote {
  if (!value || typeof value !== 'object' || !('state' in value) || !('revision' in value)
    || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0
    || !(value.state === null || (typeof value.state === 'object' && !Array.isArray(value.state)))) {
    throw new Error('Invalid training sync response.');
  }
  return { state: value.state, revision: Number(value.revision) };
}

const path = (handle: string) => `/auth/training/${encodeURIComponent(handle)}`;
const options = (accountId: string, signal: AbortSignal) => ({
  signal,
  headers: { 'X-Training-Account': accountId },
});

/** Requests use the shared same-origin client and its session/error handling. */
export const trainingSyncApi = {
  async get(accountId: string, handle: string, signal: AbortSignal): Promise<TrainingRemote> {
    const response = await cfApi.client.get<unknown>(path(handle), options(accountId, signal));
    return parseResponse(response.data);
  },
  async put(accountId: string, handle: string, state: object, revision: number, signal: AbortSignal): Promise<TrainingRemote> {
    const response = await cfApi.client.put<unknown>(path(handle), { state, expected_revision: revision }, options(accountId, signal));
    return parseResponse(response.data);
  },
  async delete(accountId: string, handle: string, revision: number, signal: AbortSignal): Promise<TrainingRemote> {
    const response = await cfApi.client.delete<unknown>(path(handle), {
      ...options(accountId, signal), data: { expected_revision: revision },
    });
    return parseResponse(response.data);
  },
};
