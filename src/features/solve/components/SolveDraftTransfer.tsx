import { useEffect, useRef, useState } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { MAX_DRAFT_BUNDLE_BYTES, parseSolveDraft, serializeSolveDraft, type PortableSolveDraft } from '@/features/solve/model/portableDraft';
import { SOLUTION_LANGUAGES } from '@/features/solve/model/solutionLanguage';

interface Props {
  draft: PortableSolveDraft;
  disabled: boolean;
  onApply: (draft: PortableSolveDraft) => void;
}

/** Transfer one problem's source and custom cases through a user-selected local file. */
export function SolveDraftTransfer({ draft, disabled, onApply }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const readGeneration = useRef(0);
  const [preview, setPreview] = useState<PortableSolveDraft | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => () => { readGeneration.current += 1; }, []);
  useEffect(() => { if (preview) previewHeading.current?.focus(); }, [preview]);

  function download() {
    let url: string | undefined;
    setError('');
    setMessage('');
    try {
      const json = serializeSolveDraft(draft);
      url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `cf-${draft.contestId}${draft.index}-${draft.language}-draft.json`;
      link.click();
      setMessage('Draft bundle download requested. Keep it private if it contains sensitive code or tests.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The draft bundle could not be downloaded.');
    } finally {
      if (url) { const created = url; window.setTimeout(() => URL.revokeObjectURL(created), 1000); }
    }
  }

  async function selectFile(file: File) {
    const generation = ++readGeneration.current;
    setPreview(null);
    setMessage('');
    setError('');
    if (file.size > MAX_DRAFT_BUNDLE_BYTES) {
      setError('The draft bundle is larger than 1 MB.');
      return;
    }
    try {
      const json = await file.text();
      if (generation !== readGeneration.current) return;
      setPreview(parseSolveDraft(json, draft.contestId, draft.index));
    } catch (cause) {
      if (generation === readGeneration.current) setError(cause instanceof Error ? cause.message : 'The draft file could not be read.');
    }
  }

  function closePreview() {
    setPreview(null);
    opener.current?.focus();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={download}>Download draft bundle</Button>
        <Button ref={opener} type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          Import draft bundle
        </Button>
        <input ref={input} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1}
          aria-label="Choose a Solve draft bundle" disabled={disabled} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void selectFile(file);
          }} />
      </div>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">
        A bundle contains the source for the current language, comparison setting and custom tests. Files stay on this device until you choose to share them.
      </p>
      {error && <p role="alert" className="text-xs text-[rgb(var(--destructive-text))]">{error}</p>}
      {message && <p role="status" className="text-xs text-[rgb(var(--muted-foreground))]">{message}</p>}
      {preview && <section aria-label="Draft bundle preview" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-3">
        <h3 ref={previewHeading} tabIndex={-1} className="font-medium text-sm">Review draft bundle</h3>
        <p className="text-xs">
          {SOLUTION_LANGUAGES.find(item => item.value === preview.language)?.label} | {preview.source.length} source characters | {preview.tests.length} custom tests | {preview.comparison} comparison
        </p>
        <p className="text-xs">Import replaces the saved source for this language and changes the comparison setting. New custom tests are appended, with duplicates skipped.</p>
        <details className="space-y-2 text-xs">
          <summary className="cursor-pointer">Inspect imported source and tests</summary>
          <label className="block">Imported source
            <textarea readOnly value={preview.source} className="input-field mt-1 min-h-24 w-full font-mono" />
          </label>
          <label className="block">Imported custom tests
            <textarea readOnly value={JSON.stringify(preview.tests, null, 2)} className="input-field mt-1 min-h-24 w-full font-mono" />
          </label>
        </details>
        <p className="text-xs">To keep the previous source, cancel, select the previewed language and download its draft first.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={disabled} onClick={() => {
            onApply(preview);
            setMessage('Draft bundle applied in this tab. Check any local storage notice before closing.');
            closePreview();
          }}>Apply draft bundle</Button>
          <Button type="button" variant="outline" size="sm" onClick={closePreview}>Cancel import</Button>
        </div>
      </section>}
    </div>
  );
}
