import { isLandingPage, type LandingPage } from './landingPage';

export const MEASUREMENT_CLAIM = 'cf-tracker-first-session-claimed-v1';
export const MEASUREMENT_SESSION = 'cf-tracker-first-session-consent-v1';
export const MEASUREMENT_WINDOW = 4 * 60 * 60 * 1000;

export interface MeasurementSession {
  token: string;
  planCreatedAt: number;
  phase: 'active' | 'revoking';
  startedSent: boolean;
  completionWanted: boolean;
  completedSent: boolean;
  landingPage?: LandingPage;
}
export type MeasurementEvent = 'started' | 'completed' | 'revoked';

export function parseMeasurementSession(raw: string | null): MeasurementSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<MeasurementSession>;
    if (!s || typeof s.token !== 'string' || !/^(?:v[23])?[a-f0-9]{64}$/.test(s.token)
      || !Number.isSafeInteger(s.planCreatedAt) || s.planCreatedAt! < 0
      || (s.phase !== 'active' && s.phase !== 'revoking') || typeof s.startedSent !== 'boolean'
      || typeof s.completionWanted !== 'boolean' || typeof s.completedSent !== 'boolean'
      || (s.completedSent && (!s.startedSent || !s.completionWanted))
      || (s.token.startsWith('v3') ? !isLandingPage(s.landingPage) : s.landingPage !== undefined)) return null;
    return { token: s.token, planCreatedAt: s.planCreatedAt!, phase: s.phase, startedSent: s.startedSent,
      completionWanted: s.completionWanted, completedSent: s.completedSent,
      ...(s.landingPage ? { landingPage: s.landingPage } : {}) };
  } catch { return null; }
}

export function newMeasurementToken(createdAt: number, includeLanding = false): string {
  const seconds = Math.floor(createdAt / 1000);
  if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 0xffffffff) throw new Error('Invalid session time.');
  const bytes = window.crypto.getRandomValues(new Uint8Array(28));
  return (includeLanding ? 'v3' : 'v2') + seconds.toString(16).padStart(8, '0') + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/** The request deliberately omits cookies, referrer and every learning/profile field. */
export async function sendMeasurement(token: string, event: MeasurementEvent, signal: AbortSignal, landing?: LandingPage): Promise<number> {
  const response = await fetch('/api/general/first-session', { method: 'POST', credentials: 'omit',
    referrerPolicy: 'no-referrer', mode: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session: token, event, consent: true,
      ...(event === 'started' && landing ? { landing_page: landing } : {}) }) });
  return response.status;
}
