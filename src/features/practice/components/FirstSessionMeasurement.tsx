import type { useFirstSessionMeasurement } from '@/features/practice/model/useFirstSessionMeasurement';

interface Props {
  measurement: ReturnType<typeof useFirstSessionMeasurement>;
  started: boolean;
}

const action = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';

export function FirstSessionMeasurement({ measurement: m, started }: Props) {
  if ((m.view === 'idle' && started) || (m.view === 'claimed' && !m.session)) return null;
  return <section aria-labelledby="first-session-measurement-title" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
    <h3 id="first-session-measurement-title" className="font-semibold">Optional Practice measurement</h3>
    <p className="text-[rgb(var(--muted-foreground))]">Help measure whether guests finish their first opted-in daily plan with a practice problem.
      We send a random session token and start or completion events within four hours. No handle, code, journal or account details are sent.</p>
    {m.view === 'idle' && <button type="button" className={action} onClick={m.arm}>Agree to measure my next session</button>}
    {m.view === 'armed' && <p role="status">Measurement is ready when you start a plan with a practice problem.</p>}
    {m.session?.phase === 'active' && <p role="status">{m.session.completedSent ? 'Completion recorded.'
      : m.expired ? 'The four-hour measurement window has ended.' : m.view === 'paused'
        ? 'Measurement is paused after returning to Practice.' : 'Measurement is enabled for this session.'}</p>}
    {m.view === 'paused' && !m.expired && !m.session?.completedSent && <button type="button" className={action} onClick={m.resume}>Resume measurement</button>}
    {m.session?.phase === 'revoking' && <p role="status">Removal is pending.</p>}
    {m.view === 'removed' && <p role="status">Measurement removed.</p>}
    {(m.view === 'armed' || m.session?.phase === 'active') && <button type="button" className={action} onClick={m.stop}>
      {m.session ? 'Stop and remove measurement' : 'Cancel measurement'}</button>}
    {m.error && <p role="alert">{m.error}</p>}
    {m.error && m.session && <button type="button" className={action} onClick={m.retry}>Retry measurement</button>}
  </section>;
}
