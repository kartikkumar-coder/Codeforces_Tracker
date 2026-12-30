import { useEffect, useState } from 'react';
import { getSessionSnapshot, isCurrentSession } from '@/shared/api/unauthorized';
import { useAccountStore } from '@/shared/state/accountStore';
import { supportApi, type WorkflowStatusResponse } from '@/features/support/supportApi';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: WorkflowStatusResponse };
const labels = { operational: 'Operational monitoring', availability: 'Public availability' };

/** Admin-only, read-only view of scheduled runs. Manual runs do not refresh these markers. */
export function WorkflowStatusPanel({ accountId }: { accountId: string }) {
  const [session] = useState(getSessionSnapshot);
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<State>({ kind: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const current = () => active && isCurrentSession(session) && useAccountStore.getState().account?.id === accountId
      && useAccountStore.getState().account?.isAdmin === true;
    void supportApi.workflowStatus(accountId, controller.signal).then(data => {
      if (current()) setState({ kind: 'ready', data });
    }).catch(() => { if (current()) setState({ kind: 'error' }); });
    return () => { active = false; controller.abort(); };
  }, [accountId, attempt, session]);
  return <section aria-labelledby="workflow-status-title" className="space-y-2">
    <h3 id="workflow-status-title" className="font-semibold">Scheduled workflow status</h3>
    <p className="text-sm">These markers show the last scheduled start. A fresh marker does not prove the workflow succeeded or an alert was delivered.</p>
    {state.kind === 'loading' && <p role="status">Loading workflow status…</p>}
    {state.kind === 'error' && <p role="alert">Workflow status is unavailable.</p>}
    {state.kind === 'ready' && <><ul className="space-y-1 text-sm">
      {state.data.workflows.map(row => <li key={row.workflow}>
        {labels[row.workflow]} · {row.outcome} · {row.scheduledAt === null ? 'No valid timestamp' :
          new Date(row.scheduledAt * 1000).toLocaleString()} · freshness limit {row.maxAgeSeconds / 3600} h
      </li>)}
    </ul>
      <h4 className="font-semibold">Detected schedule incidents</h4>
      <p className="text-sm">Times use your browser’s local zone. Up to 20 incidents are shown, with ongoing incidents first. Scheduled checks remove resolved incidents after 30 days.</p>
      {state.data.incidents.length === 0 ? <p className="text-sm">No incidents recorded yet.</p> :
        <ul className="space-y-1 text-sm">{state.data.incidents.map(incident => <li key={`${incident.workflow}-${incident.startedAt}`}>
          {labels[incident.workflow]} · {incident.initialOutcome} · detected {new Date(incident.startedAt * 1000).toLocaleString()} · {incident.recoveredAt === null ? 'ongoing' : `recovered ${new Date(incident.recoveredAt * 1000).toLocaleString()}`}
        </li>)}</ul>}
    </>}
    <button type="button" className="min-h-11 underline" onClick={() => {
      setState({ kind: 'loading' }); retry(value => value + 1);
    }}>Refresh workflow status</button>
  </section>;
}
