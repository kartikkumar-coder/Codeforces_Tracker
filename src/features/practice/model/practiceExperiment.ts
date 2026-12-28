export const EXPERIMENT_CLAIM = 'cf-tracker-practice-experiment-claim-v1';
export const EXPERIMENT_SESSION = 'cf-tracker-practice-experiment-session-v1';
export const EXPERIMENT_DURATION = 4 * 60 * 60 * 1000;
export type ExperimentArm = 'control' | 'variant';
export type ExperimentAction = 'assign' | 'completed' | 'confusing' | 'revoke';

export interface ExperimentSession {
  token: string;
  arm: ExperimentArm | null;
  revoking: boolean;
  planCreatedAt: number | null;
  completed: boolean;
  confusing: boolean;
  confusionWanted: boolean;
}

export function parseExperimentSession(raw: string | null): ExperimentSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<ExperimentSession>;
    if (!s || typeof s.token !== 'string' || !/^v2[a-f0-9]{64}$/.test(s.token)
      || (s.arm !== null && s.arm !== 'control' && s.arm !== 'variant')
      || typeof s.revoking !== 'boolean' || typeof s.completed !== 'boolean'
      || typeof s.confusing !== 'boolean' || typeof s.confusionWanted !== 'boolean'
      || (s.planCreatedAt !== null && (!Number.isSafeInteger(s.planCreatedAt) || s.planCreatedAt! < 0))
      || (s.completed && s.planCreatedAt === null) || (s.confusing && !s.confusionWanted)) return null;
    return s as ExperimentSession;
  } catch { return null; }
}

export async function experimentAvailable(signal: AbortSignal): Promise<{ available: boolean; processing: boolean }> {
  const response = await fetch('/api/general/practice-experiment', {
    credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'same-origin', signal, cache: 'no-store',
  });
  if (!response.ok) return { available: false, processing: false };
  const data: unknown = await response.json();
  return { available: !!data && typeof data === 'object' && 'available' in data && data.available === true,
    processing: !!data && typeof data === 'object' && 'processing' in data && data.processing === true };
}

export async function sendExperiment(token: string, action: ExperimentAction, signal: AbortSignal): Promise<ExperimentArm | null> {
  const response = await fetch('/api/general/practice-experiment', {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action, consent: true }),
  });
  if (action !== 'assign') {
    if (response.status !== 204) throw new Error('Experiment request failed.');
    return null;
  }
  if (!response.ok) throw new Error('Experiment assignment failed.');
  const data: unknown = await response.json();
  if (data && typeof data === 'object' && 'arm' in data && (data.arm === 'control' || data.arm === 'variant')) return data.arm;
  throw new Error('Invalid experiment assignment.');
}
