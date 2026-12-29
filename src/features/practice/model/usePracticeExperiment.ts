import { useCallback, useEffect, useRef, useState } from 'react';
import { newMeasurementToken } from '@/features/practice/model/firstSessionMeasurement';
import {
  EXPERIMENT_CLAIM, EXPERIMENT_DURATION, EXPERIMENT_SESSION, experimentAvailable, parseExperimentSession,
  sendExperiment, type ExperimentSession,
} from '@/features/practice/model/practiceExperiment';

interface Snapshot {
  session: ExperimentSession | null;
  paused: boolean;
  error: string | null;
}

function read(): Snapshot {
  try {
    const raw = sessionStorage.getItem(EXPERIMENT_SESSION);
    const claim = localStorage.getItem(EXPERIMENT_CLAIM);
    const session = parseExperimentSession(raw);
    if ((raw && !session) || (!session && claim && claim !== '1' && claim !== 'revoked')) {
      return { session: null, paused: true, error: 'Experiment storage could not be read safely.' };
    }
    const recovered = session && claim !== '1' ? { ...session, revoking: true } : session;
    return { session: recovered, paused: recovered ? !recovered.revoking && claim === '1' : !!claim, error: null };
  } catch { return { session: null, paused: true, error: 'Browser storage is unavailable.' }; }
}

/** The experiment never sends an assignment before explicit consent. */
export function usePracticeExperiment(eligible: boolean, planCreatedAt: number | null, complete: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot>(read);
  const current = useRef(snapshot);
  const [availability, setAvailability] = useState({ available: false, processing: false });
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const publish = useCallback((next: Snapshot) => { current.current = next; setSnapshot(next); }, []);
  const save = useCallback((next: Snapshot) => {
    try {
      if (next.session) sessionStorage.setItem(EXPERIMENT_SESSION, JSON.stringify(next.session));
      else sessionStorage.removeItem(EXPERIMENT_SESSION);
      publish(next);
      return true;
    } catch {
      publish({ ...next, error: 'Experiment storage is unavailable. No further events will be sent.' });
      return false;
    }
  }, [publish]);

  useEffect(() => {
    if (!eligible) return;
    let controller: AbortController | null = null;
    let processing = false;
    function refresh() {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      void experimentAvailable(signal).then(value => {
        if (!signal.aborted) { processing = value.processing; setAvailability(value); }
      }).catch(() => {
        if (!signal.aborted) { processing = false; setAvailability({ available: false, processing: false }); }
      });
    }
    refresh();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(() => { if (processing || current.current.session) refresh(); }, 60_000);
    return () => { controller?.abort(); window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [eligible, availabilityAttempt]);

  const stop = useCallback(() => {
    const s = current.current.session;
    if (!s) return;
    try { localStorage.setItem(EXPERIMENT_CLAIM, 'revoked'); } catch { /* preserve the in-memory withdrawal */ }
    const next = { session: { ...s, revoking: true }, paused: false, error: null };
    if (!save(next)) publish(next); // Withdrawal must still be attempted if storage failed.
  }, [publish, save]);

  const join = useCallback(() => {
    if (!eligible || !availability.available || current.current.session || current.current.error || planCreatedAt !== null) return;
    try {
      if (localStorage.getItem(EXPERIMENT_CLAIM)) return;
      const session: ExperimentSession = { token: newMeasurementToken(Date.now()), arm: null, revoking: false,
        planCreatedAt: null, completed: false, confusing: false, confusionWanted: false,
        protocol: 2, exposureWanted: false, exposed: false, started: false };
      sessionStorage.setItem(EXPERIMENT_SESSION, JSON.stringify(session));
      localStorage.setItem(EXPERIMENT_CLAIM, '1');
      publish({ session, paused: false, error: null });
      setClock(Date.now());
    } catch {
      try { sessionStorage.removeItem(EXPERIMENT_SESSION); } catch { /* storage unavailable */ }
      publish({ session: null, paused: true, error: 'Experiment consent could not be saved safely.' });
    }
  }, [eligible, availability.available, planCreatedAt, publish]);

  const resume = useCallback(() => {
    const old = current.current;
    if (!eligible || !availability.processing || !old.session || !old.paused) return;
    try {
      if (localStorage.getItem(EXPERIMENT_CLAIM) !== '1') { stop(); return; }
      publish({ ...old, paused: false, error: null });
    } catch { publish({ ...old, error: 'Browser storage is unavailable.' }); }
  }, [eligible, availability.processing, publish, stop]);

  useEffect(() => {
    const listener = (event: StorageEvent) => {
      if ((event.key === EXPERIMENT_CLAIM || event.key === null) && event.newValue !== '1') stop();
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, [stop]);

  useEffect(() => {
    if (!eligible && current.current.session && !current.current.session.revoking) stop();
  }, [eligible, stop]);

  const start = useCallback((time: number, hasPractice: boolean) => {
    const old = current.current;
    if (!eligible || !old.session || old.session.revoking || old.session.planCreatedAt !== null) return;
    // A late assignment cannot establish which guidance the learner saw before starting.
    if (!old.session.arm || old.paused || !availability.processing) { stop(); return; }
    if (!hasPractice) return;
    save({ ...old, session: { ...old.session, planCreatedAt: time } });
  }, [eligible, availability.processing, save, stop]);
  const confusing = useCallback(() => {
    const old = current.current;
    if (!eligible || old.paused || !old.session || old.session.revoking) return;
    save({ ...old, session: { ...old.session, confusionWanted: true } });
  }, [eligible, save]);

  const expose = useCallback(() => {
    const old = current.current;
    const s = old.session;
    if (!eligible || !availability.processing || old.paused || !s?.arm || s.protocol !== 2
      || s.revoking || s.exposureWanted || s.planCreatedAt !== null) return;
    save({ ...old, session: { ...s, exposureWanted: true } });
  }, [eligible, availability.processing, save]);

  useEffect(() => {
    const s = snapshot.session;
    if (!s) return;
    const remaining = Number.parseInt(s.token.slice(2, 10), 16) * 1000 + EXPERIMENT_DURATION - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setClock(Date.now()), remaining + 1);
    return () => window.clearTimeout(timer);
  }, [snapshot.session?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const s = snapshot.session;
    if (!s || snapshot.error || snapshot.paused || current.current.session !== s) return;
    if (!s.revoking && (!eligible || !availability.processing)) return;
    if (!s.revoking) {
      try {
        if (localStorage.getItem(EXPERIMENT_CLAIM) !== '1') { stop(); return; }
      } catch {
        queueMicrotask(() => {
          if (current.current === snapshot) publish({ ...snapshot, error: 'Browser storage is unavailable.' });
        });
        return;
      }
    }
    const expired = clock - Number.parseInt(s.token.slice(2, 10), 16) * 1000 > EXPERIMENT_DURATION;
    const action = s.revoking ? 'revoke' : expired ? null : !s.arm ? 'assign'
      : s.protocol === 2 && s.exposureWanted && !s.exposed ? 'exposed'
      : s.protocol === 2 && s.planCreatedAt !== null && !s.started ? 'started'
      : s.confusionWanted && !s.confusing ? 'confusing'
        : complete && s.planCreatedAt !== null && s.planCreatedAt === planCreatedAt && !s.completed ? 'completed' : null;
    if (!action) return;
    const controller = new AbortController();
    const request = s.protocol === 2 ? sendExperiment(s.token, action, controller.signal, 2)
      : sendExperiment(s.token, action, controller.signal);
    void request.then(arm => {
      if (controller.signal.aborted || current.current.session !== s) return;
      if (action === 'revoke') { save({ session: null, paused: true, error: null }); return; }
      save({ ...current.current, session: { ...s, ...(action === 'assign' ? { arm } : action === 'confusing'
        ? { confusing: true } : action === 'exposed' ? { exposed: true } : action === 'started'
          ? { started: true } : { completed: true }) } });
    }).catch(() => {
      if (!controller.signal.aborted) publish({ ...current.current, error: s.revoking
        ? 'Withdrawal could not be confirmed. Retry removal.' : 'Experiment request failed. Retry or withdraw.' });
    });
    return () => controller.abort();
  }, [eligible, availability.processing, snapshot, clock, complete, planCreatedAt, attempt, publish, save, stop]);

  const retry = useCallback(() => {
    const old = current.current;
    if (!old.session) { publish(read()); return; }
    if (!save({ ...old, error: null }) && !old.session.revoking) return;
    if (old.session.revoking && current.current.error) publish({ ...old, error: null });
    setAttempt(n => n + 1);
  }, [publish, save]);
  const refreshAvailability = useCallback(() => setAvailabilityAttempt(n => n + 1), []);
  const expired = !!snapshot.session && clock - Number.parseInt(snapshot.session.token.slice(2, 10), 16) * 1000 > EXPERIMENT_DURATION;
  return { ...snapshot, available: eligible && availability.available, processing: eligible && availability.processing,
    expired, join, resume, stop, retry, refreshAvailability, start, confusing, expose };
}
