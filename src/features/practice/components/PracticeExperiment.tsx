import type { usePracticeExperiment } from '@/features/practice/model/usePracticeExperiment';

interface Props {
  experiment: ReturnType<typeof usePracticeExperiment>;
  started: boolean;
}

const action = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';

export function PracticeExperiment({ experiment: e, started }: Props) {
  if (!e.session && !e.error && (!e.available || started || e.paused)) return null;
  return <section aria-labelledby="practice-experiment-title" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
    <h3 id="practice-experiment-title" className="font-semibold">Optional Practice study</h3>
    <p>Help compare two ways of explaining an upcoming session. If you agree, we randomly choose a version and record
      when the ready session preview is shown, whether you start or finish a full Practice checklist, and whether you report
      confusing guidance within four hours. We send a random token and these
      events without your account, handle, code or journal. You can withdraw here.</p>
    {!e.session && !started && !e.paused && !e.error &&
      <button type="button" className={action} onClick={e.join}>Agree and join the study</button>}
    {e.session && <p role="status">{e.session.revoking ? 'Withdrawal pending.' : e.paused ? 'Study paused after returning.'
      : e.expired ? 'The study window has ended.' : e.session.arm ? 'Study joined.' : 'Joining the study.'}</p>}
    {e.session && !e.processing && !e.session.revoking && !e.expired && <div className="space-y-1">
      <p role="status">Study processing is unavailable. Your normal Practice path remains available.</p>
      <button type="button" className={action} onClick={e.refreshAvailability}>Check study availability</button>
    </div>}
    {e.session && e.processing && e.paused && !e.session.revoking && !e.expired &&
      <button type="button" className={action} onClick={e.resume}>Resume study</button>}
    {e.session?.arm && !e.paused && !e.expired && !e.session.revoking &&
      <button type="button" className={action} disabled={e.session.confusionWanted} onClick={e.confusing}>
        {e.session.confusing ? 'Confusing guidance reported' : 'Report confusing guidance'}
      </button>}
    {e.session && !e.session.revoking && <button type="button" className={action} onClick={e.stop}>Withdraw from study</button>}
    {e.error && <p role="alert">{e.error}</p>}
    {e.error && <button type="button" className={action} onClick={e.retry}>
      {e.session ? 'Retry study request' : 'Retry study storage'}
    </button>}
  </section>;
}
