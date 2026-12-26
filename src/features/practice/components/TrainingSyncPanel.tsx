import { useState } from 'react';
import type { useTrainingSync } from '@/features/practice/model/useTrainingSync';

interface Props {
  accountAvailable: boolean;
  sync: ReturnType<typeof useTrainingSync>;
}

const button = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50';

export function TrainingSyncPanel({ accountAvailable, sync }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busy = sync.status === 'loading' || sync.status === 'saving';
  const labels = {
    off: 'Sync is off.', loading: 'Checking the server copy…', saving: 'Saving training…',
    synced: 'Training is synced.', offline: 'Sync is paused while the server is unavailable.',
    conflict: 'Choose which copy to keep.', error: 'Sync needs attention.',
  };
  return (
    <section aria-labelledby="training-sync-heading" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
      <h3 id="training-sync-heading" className="font-semibold text-[rgb(var(--foreground))]">Training sync</h3>
      <p className="text-[rgb(var(--muted-foreground))]">
        {accountAvailable
          ? 'Optional sync uploads this profile’s plans, reviews and review history, mistake journal, learning goals and difficulty settings to your account. Diagnostic answers and insight preferences stay in this browser.'
          : 'Sign in and open a profile to sync training across devices. You can continue training in this browser.'}
      </p>
      {accountAvailable && <>
        <p role="status" aria-live="polite" className="text-[rgb(var(--muted-foreground))]">{labels[sync.status]} {sync.message}</p>
        <div className="flex flex-wrap gap-2">
          {!sync.enabled && !busy && <button type="button" className={button} onClick={sync.enable}>Enable training sync</button>}
          {sync.enabled && <button type="button" className={button} onClick={() => { setConfirmDelete(false); sync.disable(); }}>Disable sync</button>}
          {(sync.status === 'offline' || sync.status === 'error') &&
            <button type="button" className={button} onClick={sync.retry}>Retry sync</button>}
          {sync.status === 'conflict' && <>
            <button type="button" className={button} onClick={sync.useRemote}>Use server copy</button>
            <button type="button" className={button} onClick={sync.keepLocal}>Keep this browser’s copy</button>
          </>}
          {!confirmDelete && !busy && <button type="button" className={button} onClick={() => setConfirmDelete(true)}>Delete server copy</button>}
        </div>
        {confirmDelete && <div className="space-y-2">
          <p>Delete the synced server copy and turn off sync? Your local copy will remain.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => { setConfirmDelete(false); sync.deleteRemote(); }}>Confirm server deletion</button>
            <button type="button" className={button} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </div>}
      </>}
    </section>
  );
}
