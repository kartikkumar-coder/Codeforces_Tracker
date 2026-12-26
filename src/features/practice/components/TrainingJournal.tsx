import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { MISTAKE_CATEGORIES, type MistakeCategory, type MistakeEntry } from '@/features/practice/model/trainingStore';
import { Button } from '@/shared/components/ui/Button';
import { requestSolveNavigation, solvePath } from '@/app/navigation';

interface Props {
  entries: readonly MistakeEntry[];
  draft: MistakeEntry | null;
  onBegin: () => void;
  onDraft: (draft: MistakeEntry | null) => void;
  onSave: (entry: MistakeEntry) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string) => void;
  error: string | null;
  onSaveAsNew: () => void;
}

export function TrainingJournal({ entries, draft, onBegin, onDraft, onSave, onDelete, onToggle, error, onSaveAsNew }: Props) {
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(true);
  const draftId = draft?.id;
  useEffect(() => { if (draftId) noteRef.current?.focus(); }, [draftId]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft || !draft.note.trim()) return;
    onSave({ ...draft, note: draft.note.trim(), updatedAt: Date.now() });
  };
  const visible = entries.filter(entry => showResolved || !entry.resolved).slice().sort((a, b) => b.updatedAt - a.updatedAt);
  const openProblem = (event: MouseEvent<HTMLAnchorElement>, contestId: number, index: string) => {
    if (draft || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestSolveNavigation(contestId, index);
  };
  return <section aria-labelledby="training-journal-title" className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 id="training-journal-title" className="text-xl font-semibold text-[rgb(var(--foreground))]">Mistake journal</h3>
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">Record what went wrong and how you will approach it next time. Entries stay in this browser.</p></div>
      {!draft && <Button type="button" variant="outline" onClick={onBegin}>Add journal entry</Button>}
    </div>
    {error && <div role="alert" className="space-y-2 text-sm text-[rgb(var(--warning-text))]">
      <p>{error}</p>{draft && <Button type="button" variant="outline" size="sm" onClick={onSaveAsNew}>Keep draft as new entry</Button>}
    </div>}
    {draft && <form onSubmit={submit} className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
      <h4 className="font-semibold">{entries.some(entry => entry.id === draft.id) ? 'Edit entry' : 'New entry'}</h4>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Drafts are kept in this tab when session storage is available.</p>
      {draft.problem && <p className="text-sm text-[rgb(var(--muted-foreground))]">Problem {draft.problem.contestId}{draft.problem.index} · {draft.problem.name}</p>}
      <label className="block text-sm font-medium">Topic
        <select value={draft.topicId} onChange={event => onDraft({ ...draft, topicId: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3">
          {PRACTICE_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Mistake type
        <select value={draft.category} onChange={event => onDraft({ ...draft, category: event.target.value as MistakeCategory })} className="mt-1 min-h-11 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3">
          {MISTAKE_CATEGORIES.map(category => <option key={category}>{category}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">What will you change next time?
        <textarea ref={noteRef} required maxLength={2000} value={draft.note} onChange={event => onDraft({ ...draft, note: event.target.value })}
          className="mt-1 min-h-24 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] p-3" />
      </label>
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={!draft.note.trim()}>Save entry</Button>
        <Button type="button" variant="outline" onClick={() => onDraft(null)}>Cancel</Button></div>
    </form>}
    {entries.length > 0 && <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showResolved} onChange={event => setShowResolved(event.target.checked)} /> Show resolved entries</label>}
    {visible.length === 0 && <p className="text-sm text-[rgb(var(--muted-foreground))]">{entries.length ? 'No open entries.' : 'No mistakes recorded yet.'}</p>}
    <ul className="space-y-3">{visible.map(entry => <li key={entry.id} className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
      <p className="text-sm font-semibold">{PRACTICE_TOPICS.find(topic => topic.id === entry.topicId)?.title} · {entry.category} · {entry.resolved ? 'Resolved' : 'Open'}</p>
      {entry.problem && <a className="text-sm text-[rgb(var(--primary))] underline" href={solvePath(entry.problem.contestId, entry.problem.index)}
        target="_blank" rel="noreferrer" onClick={event => openProblem(event, entry.problem!.contestId, entry.problem!.index)}>{entry.problem.contestId}{entry.problem.index} · {entry.problem.name}</a>}
      <p className="whitespace-pre-wrap break-words text-sm">{entry.note}</p>
      {deleteId === entry.id ? <div className="flex flex-wrap items-center gap-3"><span className="text-sm">Delete this entry?</span>
        <Button type="button" variant="outline" onClick={() => { onDelete(entry.id); setDeleteId(null); }}>Confirm delete</Button>
        <Button type="button" variant="ghost" onClick={() => setDeleteId(null)}>Cancel delete</Button></div>
        : <div className="flex flex-wrap gap-3"><Button type="button" variant="ghost" disabled={!!draft} onClick={() => onDraft({ ...entry })}>Edit</Button>
          <Button type="button" variant="ghost" onClick={() => onToggle(entry.id)}>{entry.resolved ? 'Reopen' : 'Resolve'}</Button>
          <Button type="button" variant="ghost" onClick={() => setDeleteId(entry.id)}>Delete</Button></div>}
    </li>)}</ul>
  </section>;
}
