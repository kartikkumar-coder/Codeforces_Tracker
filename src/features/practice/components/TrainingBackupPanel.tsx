import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  createTrainingBackup, parseTrainingBackup, previewTrainingBackup, TRAINING_BACKUP_LIMIT,
  type BackupProfile, type TrainingBackup,
} from '@/features/practice/model/trainingBackup';
import { readTrainingState, type TrainingState } from '@/features/practice/model/trainingStore';

interface Props {
  profile: BackupProfile;
  state: TrainingState;
  storageKey: string;
  blockedReason: string | null;
  syncBlocked: boolean;
  onMerge: (backup: TrainingBackup, baseline: string) => { ok: boolean; message: string };
}

const button = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50';

export function TrainingBackupPanel({ profile, state, storageKey, blockedReason, syncBlocked, onMerge }: Props) {
  const [backup, setBackup] = useState<TrainingBackup | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const generation = useRef(0);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => backup ? previewTrainingBackup(state, backup) : null, [state, backup]);

  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => { if (backup) previewHeading.current?.focus(); }, [backup]);

  const exportFile = () => {
    if (blockedReason) return;
    const latest = readTrainingState(storageKey);
    if (latest.error || JSON.stringify(latest.state) !== JSON.stringify(state)) {
      setError('Training changed or could not be read. Reload the saved copy before exporting.'); setMessage(''); return;
    }
    const result = createTrainingBackup(profile, latest.state, Date.now());
    if (result.error !== null) { setError(result.error); setMessage(''); return; }
    let url: string | null = null;
    try {
      url = URL.createObjectURL(new Blob([result.value], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cf-tracker-training-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); }
      setError(''); setMessage('Backup download prepared. Keep the file somewhere private.');
    } catch {
      setError('The backup download could not be prepared in this browser.'); setMessage('');
    } finally {
      if (url) { const created = url; window.setTimeout(() => URL.revokeObjectURL(created), 1000); }
    }
  };

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    const request = ++generation.current;
    setBackup(null); setError(''); setMessage(''); setReading(false);
    if (!file || blockedReason) return;
    if (file.size > TRAINING_BACKUP_LIMIT) { setError('The backup exceeds the 2 MB limit.'); return; }
    setReading(true);
    try {
      const text = await file.text();
      if (request !== generation.current) return;
      const parsed = parseTrainingBackup(text, profile);
      if (parsed.error !== null) setError(parsed.error);
      else setBackup(parsed.value);
    } catch {
      if (request === generation.current) setError('The selected file could not be read.');
    } finally {
      if (request === generation.current) setReading(false);
    }
  };

  const merge = () => {
    if (!backup || !preview || preview.error || blockedReason || syncBlocked) return;
    const result = onMerge(backup, JSON.stringify(state));
    if (result.ok) { setBackup(null); setError(''); setMessage(result.message); fileInput.current?.focus(); }
    else { setError(result.message); setMessage(''); }
  };

  const summary = preview?.value?.summary;
  const hasAdditions = !!summary && summary.cardsAdded + summary.journalAdded + summary.reviewsAdded > 0;
  return <section aria-labelledby="training-backup-title" className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
    <h3 id="training-backup-title" className="font-semibold text-[rgb(var(--foreground))]">Local training backup</h3>
    <p className="text-[rgb(var(--muted-foreground))]">
      Download review cards, review history, journal entries and the current plan as a private JSON file. Restore previews additions before merging.
      The file includes the account identifier and handle for matching, and the plan snapshot may contain a target.
      Existing records, plan, settings and difficulty targets stay unchanged. Learning progress, goals, checkpoints, drafts, credentials and sync settings are excluded.
      Enabling sync later may upload the merged records.
    </p>
    {blockedReason && <p role="status">{blockedReason}</p>}
    <button type="button" className={button} disabled={!!blockedReason} onClick={exportFile}>Download training backup</button>
    <div>
      <label htmlFor="training-backup-file" className="block font-medium">Choose a training backup to preview</label>
      <input ref={fileInput} id="training-backup-file" type="file" accept=".json,application/json" aria-describedby="training-backup-file-help" disabled={!!blockedReason}
        onChange={event => void selectFile(event)} className="mt-2 block w-full rounded-lg border border-[rgb(var(--card-border))] p-2 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]" />
      <p id="training-backup-file-help" className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">JSON files up to 2 MB. Files are read in this browser.</p>
    </div>
    {reading && <p role="status">Reading backup…</p>}
    {backup && preview && <div className="space-y-2 rounded-lg bg-[rgb(var(--muted))]/40 p-3">
      <h4 ref={previewHeading} tabIndex={-1} className="font-semibold">Backup preview</h4>
      <p>Profile {backup.profile.handle || 'guest'} · Exported {new Date(backup.exportedAt).toLocaleString()}</p>
      {preview.error ? <p role="alert">{preview.error}</p> : summary && <>
        <ul className="list-disc space-y-1 pl-5">
          <li>Review cards to add · {summary.cardsAdded}</li>
          <li>Journal entries to add · {summary.journalAdded}</li>
          <li>Review grades to add · {summary.reviewsAdded}</li>
          <li>{summary.existingKept} existing records kept, including {summary.conflictingKept} differing records</li>
          {summary.dismissedSkipped > 0 && <li>{summary.dismissedSkipped} locally dismissed cards skipped</li>}
          {summary.olderReviewsSkipped > 0 && <li>{summary.olderReviewsSkipped} older imported grades exceed the history limit and will be skipped</li>}
          {summary.hasArchivedPlan && <li>The archived plan is included for reference. Your current plan will be kept.</li>}
        </ul>
        {syncBlocked && <p role="status">Disable training sync before merging. This restore stays local.</p>}
        {!hasAdditions && <p>No new records to merge.</p>}
        <button type="button" className={button} disabled={!!blockedReason || syncBlocked || !hasAdditions} onClick={merge}>Confirm local merge</button>
      </>}
      <button type="button" className={button + ' ml-2'} onClick={() => { generation.current++; setBackup(null); setError(''); fileInput.current?.focus(); }}>Cancel preview</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
