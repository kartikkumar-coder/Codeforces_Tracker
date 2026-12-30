import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createOpportunityBackup, OPPORTUNITY_BACKUP_LIMIT, parseOpportunityBackup, previewOpportunityBackup,
  type OpportunityBackup } from '@/features/practice/model/opportunityBackup';
import { type OpportunityStore } from '@/features/practice/model/opportunityPlanner';
import { readOpportunityStore } from '@/features/practice/model/useOpportunityPlanner';
import { type BackupProfile } from '@/features/practice/model/trainingBackup';

const button = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-60';

interface Props {
  profile: BackupProfile;
  storageKey: string;
  store: OpportunityStore;
  blocked: boolean;
  update: (change: (current: OpportunityStore) => OpportunityStore | null) => boolean;
  reload: () => void;
}

export function OpportunityBackupPanel({ profile, storageKey, store, blocked, update, reload }: Props) {
  const [backup, setBackup] = useState<OpportunityBackup | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const generation = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const preview = useMemo(() => backup ? previewOpportunityBackup(store, backup) : null, [store, backup]);
  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => { if (backup) previewHeading.current?.focus(); }, [backup]);

  function download() {
    if (blocked) return;
    setError(''); setMessage('');
    const latest = readOpportunityStore(storageKey);
    if (latest.error) { setError(latest.error); return; }
    const result = createOpportunityBackup(profile, latest.store, Date.now());
    if (result.error !== null) { setError(result.error); return; }
    let url: string | null = null;
    try {
      url = URL.createObjectURL(new Blob([result.value], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cf-tracker-opportunities-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); }
      reload();
      setMessage('Backup download prepared. Keep the file somewhere private.');
    } catch { setError('The backup download could not be prepared in this browser.'); }
    finally { if (url) { const created = url; window.setTimeout(() => URL.revokeObjectURL(created), 1000); } }
  }

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    const request = ++generation.current;
    setBackup(null); setError(''); setMessage(''); setReading(false);
    if (!file || blocked) return;
    if (file.size > OPPORTUNITY_BACKUP_LIMIT) { setError('The backup exceeds the 256 KB limit.'); return; }
    setReading(true);
    try {
      const text = await file.text();
      if (request !== generation.current) return;
      const result = parseOpportunityBackup(text, profile);
      if (result.error !== null) setError(result.error);
      else { reload(); setBackup(result.value); }
    } catch { if (request === generation.current) setError('The selected file could not be read.'); }
    finally { if (request === generation.current) setReading(false); }
  }

  function merge() {
    if (!backup || !preview || preview.error !== null || !preview.value.added || blocked) return;
    const baseline = JSON.stringify(store);
    const saved = update(current => {
      if (JSON.stringify(current) !== baseline) return null;
      const result = previewOpportunityBackup(current, backup);
      return result.error === null ? result.value.merged : null;
    });
    if (saved) {
      setBackup(null); setError(''); setMessage('Opportunity plans merged in this browser.'); fileInput.current?.focus();
    } else setError('Plans changed or could not be saved. Review the latest preview and retry.');
  }

  return <details className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
    <summary className="cursor-pointer font-medium text-[rgb(var(--primary))] focus-visible:outline-2"><span id="opportunity-backup-title" tabIndex={-1}>Back up or restore opportunity plans</span></summary>
    <div className="mt-3 space-y-3">
      <p>Download a private JSON file for this account and Codeforces profile. It includes competition links, checklists and any self-reported prize amounts. Restore adds new plans and keeps existing ones on conflicts.</p>
      <button type="button" className={button} disabled={blocked} onClick={download}>Download opportunity backup</button>
      <div>
        <label htmlFor="opportunity-backup-file" className="block font-medium">Choose an opportunity backup to preview</label>
        <input ref={fileInput} id="opportunity-backup-file" type="file" accept=".json,application/json" disabled={blocked}
          aria-describedby="opportunity-backup-help" onChange={event => void selectFile(event)}
          className="mt-2 block w-full rounded-lg border border-[rgb(var(--card-border))] p-2 focus-visible:outline-2" />
        <p id="opportunity-backup-help" className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">JSON files up to 256 KB are read in this browser.</p>
      </div>
      {reading && <p role="status">Reading backup…</p>}
      {backup && preview && <div className="space-y-2 rounded-lg bg-[rgb(var(--muted))]/40 p-3">
        <h4 ref={previewHeading} tabIndex={-1} className="font-semibold">Opportunity backup preview</h4>
        <p>Exported {new Date(backup.exportedAt).toLocaleString()}</p>
        {preview.error !== null ? <p role="alert">{preview.error}</p> : <>
          <ul className="list-disc pl-5">
            <li>Plans to add · {preview.value.added}</li>
            <li>Identical plans kept · {preview.value.duplicates}</li>
            <li>Conflicting plans kept locally · {preview.value.conflicts}</li>
            <li>Plans skipped at the 20-plan limit · {preview.value.atCapacity}</li>
          </ul>
          <button type="button" className={button} disabled={blocked || !preview.value.added} onClick={merge}>Confirm local merge</button>
        </>}
        <button type="button" className={button} onClick={() => { generation.current++; setBackup(null); setError(''); fileInput.current?.focus(); }}>Cancel preview</button>
      </div>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  </details>;
}
