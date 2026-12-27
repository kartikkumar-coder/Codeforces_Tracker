import { useState } from 'react';
import { languageExample } from '@/features/solve/model/languageExamples';
import { LANGUAGE_NOTES, SOLUTION_LANGUAGES, starterSource, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';

interface Props {
  target: { contestId: number; index: string };
  language: SolutionLanguage;
}

/** Viewing an example never changes a learner's editor or saved draft. */
export function LanguageStudy({ target, language }: Props) {
  const [preview, setPreview] = useState(language);
  const [copyMessage, setCopyMessage] = useState('');
  const example = languageExample(target, preview);
  const source = example?.source ?? starterSource(preview);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(source);
      setCopyMessage('Copied the reference code. Your editor is unchanged.');
    } catch {
      setCopyMessage('Clipboard unavailable. Select the code to copy it manually.');
    }
  };
  return <details className="rounded-xl border border-[rgb(var(--card-border))] p-3">
    <summary className="cursor-pointer text-sm font-medium text-[rgb(var(--foreground))]">Language study</summary>
    <div className="mt-3 space-y-3 text-sm">
      <p>Compare input handling and language idioms. Opening this reference leaves your solution draft unchanged.</p>
      <label className="block">Reference language
        <select className="input-field mt-1 block min-h-10 w-full" value={preview} onChange={event => {
          setPreview(event.target.value as SolutionLanguage); setCopyMessage('');
        }}>
          {SOLUTION_LANGUAGES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>
      <p>{LANGUAGE_NOTES[preview].input}</p>
      <p className="text-[rgb(var(--muted-foreground))]">{LANGUAGE_NOTES[preview].runtime}</p>
      {example ? <><h3 className="font-semibold">{example.title}</h3><p>{example.complexity}</p></>
        : <p>No worked example is available for this problem. The starter template is shown below.</p>}
      <pre tabIndex={0} aria-label="Language reference code" className="max-h-96 overflow-auto rounded-lg bg-[rgb(var(--muted))]/30 p-3 text-xs"><code>{source}</code></pre>
      <button type="button" className="min-h-10 rounded-lg border border-[rgb(var(--card-border))] px-3 text-[rgb(var(--primary))] focus-visible:outline-2" onClick={() => void copy()}>Copy reference code</button>
      {copyMessage && <p role="status">{copyMessage}</p>}
    </div>
  </details>;
}
