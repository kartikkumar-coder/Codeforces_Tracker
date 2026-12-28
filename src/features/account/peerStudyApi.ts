import { cfApi } from '@/shared/api/api';

export interface SharedGoal {
  target: number;
  completed: number;
}

export interface StudyChallenge {
  id: string;
  topicId: string;
  role: 'owner' | 'peer';
  status: 'pending' | 'active';
  otherHandle: string;
  ownGoal: SharedGoal;
  otherGoal: SharedGoal | null;
  ownGoalUpdatedAt?: number | null;
  otherGoalUpdatedAt?: number | null;
  expiresAt: number | null;
}

export interface InvitationPreview {
  topicId: string;
  goal: SharedGoal;
}

function options(account: string, signal: AbortSignal) {
  return { headers: { 'X-Peer-Account': account }, signal };
}

export const peerStudyApi = {
  async list(account: string, signal: AbortSignal) {
    const response = await cfApi.client.get<{ challenges: StudyChallenge[] }>('/peer-study/challenges', options(account, signal));
    return response.data.challenges;
  },
  async create(account: string, friendHandle: string, topicId: string, goal: SharedGoal, signal: AbortSignal) {
    const response = await cfApi.client.post<{ id: string; token: string }>(
      '/peer-study/challenges', { friendHandle, topicId, goal }, options(account, signal)
    );
    return response.data;
  },
  async preview(account: string, token: string, signal: AbortSignal) {
    const response = await cfApi.client.post<InvitationPreview>('/peer-study/preview', { token }, options(account, signal));
    return response.data;
  },
  async accept(account: string, token: string, friendHandle: string, goal: SharedGoal, signal: AbortSignal) {
    await cfApi.client.post('/peer-study/accept', { token, friendHandle, goal }, options(account, signal));
  },
  async update(account: string, id: string, goal: SharedGoal, signal: AbortSignal) {
    await cfApi.client.put(`/peer-study/challenges/${encodeURIComponent(id)}/goal`, goal, options(account, signal));
  },
  async revoke(account: string, id: string, signal: AbortSignal) {
    await cfApi.client.delete(`/peer-study/challenges/${encodeURIComponent(id)}`, options(account, signal));
  },
};
