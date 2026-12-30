import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MEASUREMENT_CLAIM, MEASUREMENT_SESSION, MEASUREMENT_WINDOW, newMeasurementToken, parseMeasurementSession,
  sendMeasurement, type MeasurementSession,
} from '@/features/practice/model/firstSessionMeasurement';
import { currentLandingPage } from '@/features/practice/model/landingPage';

type View = 'idle' | 'armed' | 'claimed' | 'paused' | 'removed' | 'blocked';
interface Snapshot { view: View; session: MeasurementSession | null; error: string | null }

function readSnapshot(eligible: boolean): Snapshot {
  if (!eligible) return { view: 'idle', session: null, error: null };
  try {
    const raw = window.sessionStorage.getItem(MEASUREMENT_SESSION);
    let session = parseMeasurementSession(raw);
    const claim = window.localStorage.getItem(MEASUREMENT_CLAIM);
    const claimed = claim === '1' || claim === 'revoked';
    if (claim && !claimed) return { view: 'blocked', session: null, error: 'Measurement storage could not be read safely.' };
    if (raw && (!session || !claimed)) return { view: 'blocked', session: null, error: 'Measurement storage could not be read safely.' };
    if (claim === 'revoked' && session) session = { ...session, phase: 'revoking' };
    // A failed withdrawal may be impossible to persist. Never resume collection
    // automatically after a reload, even if an older consent record survives.
    return { view: session?.phase === 'active' ? 'paused' : claimed ? 'claimed' : 'idle', session, error: null };
  } catch { return { view: 'blocked', session: null, error: 'Browser storage is unavailable. Measurement stays off.' }; }
}

export function useFirstSessionMeasurement(eligible: boolean, planCreatedAt: number | null, complete: boolean) {
  const [snapshot, setSnapshot] = useState(() => readSnapshot(eligible));
  const current = useRef(snapshot);
  const includeLanding = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const publish = useCallback((next: Snapshot) => { current.current = next; setSnapshot(next); }, []);
  const save = useCallback((next: Snapshot): boolean => {
    try {
      if (next.session) window.sessionStorage.setItem(MEASUREMENT_SESSION, JSON.stringify(next.session));
      else window.sessionStorage.removeItem(MEASUREMENT_SESSION);
      publish(next); return true;
    } catch {
      // Keep the pending transition in memory for a retry, while retaining the
      // token if removing the stored session failed.
      publish({ ...(next.session ? next : current.current), error: 'Measurement storage is unavailable. No further events will be sent.' });
      return false;
    }
  }, [publish]);

  const arm = useCallback((includePage = false) => {
    if (!eligible || current.current.view !== 'idle') return;
    try {
      if (window.localStorage.getItem(MEASUREMENT_CLAIM)) { publish({ view: 'claimed', session: null, error: null }); return; }
      includeLanding.current = includePage;
      publish({ view: 'armed', session: null, error: null });
    } catch { publish({ view: 'blocked', session: null, error: 'Browser storage is unavailable. Measurement stays off.' }); }
  }, [eligible, publish]);

  const start = useCallback((createdAt: number, hasPractice: boolean) => {
    if (!eligible || !hasPractice || current.current.view !== 'armed') return;
    try {
      if (window.localStorage.getItem(MEASUREMENT_CLAIM)) { publish({ view: 'claimed', session: null, error: null }); return; }
      const landing = includeLanding.current ? currentLandingPage() : undefined;
      const session: MeasurementSession = { token: newMeasurementToken(createdAt, !!landing), planCreatedAt: createdAt, phase: 'active',
        startedSent: false, completionWanted: false, completedSent: false, ...(landing ? { landingPage: landing } : {}) };
      window.sessionStorage.setItem(MEASUREMENT_SESSION, JSON.stringify(session));
      window.localStorage.setItem(MEASUREMENT_CLAIM, '1');
      setClock(createdAt);
      publish({ view: 'claimed', session, error: null });
    } catch {
      try { window.sessionStorage.removeItem(MEASUREMENT_SESSION); } catch { /* storage unavailable */ }
      publish({ view: 'blocked', session: null, error: 'Measurement could not be enabled safely.' });
    }
  }, [eligible, publish]);

  const stop = useCallback(() => {
    if (!eligible) return;
    const old = current.current;
    if (!old.session) { publish({ view: 'idle', session: null, error: null }); return; }
    const next: Snapshot = { ...old, view: 'claimed', session: { ...old.session, phase: 'revoking' }, error: null };
    // Remember withdrawal before sending anything. A reloaded tab must only retry removal.
    try {
      if (window.localStorage.getItem(MEASUREMENT_CLAIM) !== null) window.localStorage.setItem(MEASUREMENT_CLAIM, 'revoked');
    } catch { /* try session storage */ }
    try { window.sessionStorage.setItem(MEASUREMENT_SESSION, JSON.stringify(next.session)); } catch { /* revoke in memory */ }
    publish(next);
  }, [eligible, publish]);

  const resume = useCallback(() => {
    const old = current.current;
    if (!eligible || old.view !== 'paused' || !old.session) return;
    try {
      if (window.localStorage.getItem(MEASUREMENT_CLAIM) !== '1') { stop(); return; }
      publish({ ...old, view: 'claimed', error: null });
    } catch { publish({ ...old, error: 'Browser storage is unavailable. Measurement stays paused.' }); }
  }, [eligible, publish, stop]);

  useEffect(() => {
    if (!eligible) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== MEASUREMENT_CLAIM) return;
      if (event.newValue === '1' || !current.current.session || current.current.session.phase === 'revoking') return;
      stop();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [eligible, stop]);

  useEffect(() => {
    const created = snapshot.session?.planCreatedAt;
    if (!eligible || created === undefined) return;
    const remaining = created + MEASUREMENT_WINDOW - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setClock(Date.now()), remaining + 1);
    return () => window.clearTimeout(timer);
  }, [eligible, snapshot.session?.planCreatedAt]);

  useEffect(() => {
    const s = snapshot.session;
    if (!eligible || snapshot.view === 'paused' || !s || current.current.session !== s || s.phase !== 'active' || s.completionWanted || !complete || s.planCreatedAt !== planCreatedAt
      || Date.now() - s.planCreatedAt > MEASUREMENT_WINDOW) return;
    save({ ...current.current, session: { ...s, completionWanted: true } });
  }, [eligible, planCreatedAt, complete, snapshot.view, snapshot.session, save]);

  useEffect(() => {
    const s = snapshot.session;
    if (!eligible || snapshot.view === 'paused' || !s || current.current.session !== s || snapshot.error) return;
    if (s.phase === 'active') {
      try {
        if (window.localStorage.getItem(MEASUREMENT_CLAIM) !== '1') { stop(); return; }
      } catch {
        publish({ ...current.current, error: 'Measurement storage is unavailable. No further events will be sent.' });
        return;
      }
    }
    const expired = Date.now() - s.planCreatedAt > MEASUREMENT_WINDOW || Date.now() < s.planCreatedAt;
    const event = s.phase === 'revoking' ? 'revoked' : expired ? null : !s.startedSent ? 'started'
      : s.completionWanted && !s.completedSent ? 'completed' : null;
    if (!event) return;
    const controller = new AbortController();
    let active = true;
    void sendMeasurement(s.token, event, controller.signal, event === 'started' ? s.landingPage : undefined).then(status => {
      if (!active) return;
      if (status !== 204) throw new Error('unavailable');
      if (event === 'revoked') { save({ view: 'removed', session: null, error: null }); return; }
      const latest = current.current.session;
      if (!latest || latest.token !== s.token || latest.phase !== 'active') return;
      save({ ...current.current, session: { ...latest, ...(event === 'started' ? { startedSent: true } : { completedSent: true }) } });
    }).catch(() => {
      if (active) publish({ ...current.current, error: event === 'revoked'
        ? 'Could not remove the measurement yet. Retry removal.' : 'Measurement could not be sent. You can retry or stop it.' });
    });
    return () => { active = false; controller.abort(); };
  }, [eligible, snapshot.view, snapshot.session, snapshot.error, attempt, publish, save, stop]);

  const retry = useCallback(() => {
    if (!eligible || !current.current.session) return;
    if (current.current.session.phase === 'revoking') publish({ ...current.current, error: null });
    else if (!save({ ...current.current, error: null })) return;
    setAttempt(n => n + 1);
  }, [eligible, publish, save]);
  const expired = !!snapshot.session && clock - snapshot.session.planCreatedAt > MEASUREMENT_WINDOW;
  return { ...snapshot, expired, arm, start, stop, resume, retry };
}
