import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createOpportunity, deadlineDescription, formatPrizeAmount, isDeadlineUpcoming, OPPORTUNITY_STEPS, opportunityStorageKey, opportunityUrl, parsePrizeAmount,
  PRIZE_CURRENCIES, validDeadlineDetails, type Opportunity, type OpportunityStep, type PrizeCurrency } from '@/features/practice/model/opportunityPlanner';
import { readOpportunityStore, useOpportunityPlanner } from '@/features/practice/model/useOpportunityPlanner';
import { buildOpportunityCalendar } from '@/features/practice/model/opportunityCalendar';
import { localDay } from '@/features/practice/model/trainingStore';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { OpportunityBackupPanel } from '@/features/practice/components/OpportunityBackupPanel';
import { type BackupProfile } from '@/features/practice/model/trainingBackup';

const field = 'min-h-11 w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-sm text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';
const button = 'inline-flex min-h-11 items-center rounded-lg border border-[rgb(var(--card-border))] px-3 text-sm font-medium text-[rgb(var(--primary))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-60';
const stepLabels: Record<OpportunityStep, string> = { rules: 'Read the official rules', eligibility: 'Check my eligibility',
  preparation: 'Prepare my entry', submission: 'Submit on the official site' };
const directories = [
  ['Codeforces contests', 'https://codeforces.com/contests'],
  ['Devpost hackathons', 'https://devpost.com/hackathons/'],
  ['ICPC', 'https://icpc.global/'],
] as const;
const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface Draft { id: string | null; revision: number; title: string; url: string; deadline: string; deadlineTime: string; deadlineUtcOffset: string; topicId: string | null }

function Planner({ storageKey, profile, onOpenTopic }: { storageKey: string; profile: BackupProfile; onOpenTopic?: (id: string) => void }) {
  const { store, error, update, reload } = useOpportunityPlanner(storageKey);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const exportGeneration = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  const today = localDay(now);
  const [receiptDraft, setReceiptDraft] = useState<{ id: string; revision: number; currency: PrizeCurrency; amount: string } | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const draftOpen = !!draft;
  const receiptId = receiptDraft?.id;
  useEffect(() => { if (draftOpen) titleInput.current?.focus(); }, [draftOpen]);
  useEffect(() => { if (receiptId) amountInput.current?.focus(); }, [receiptId]);
  useEffect(() => () => { exportGeneration.current++; }, []);
  useEffect(() => {
    const refreshDay = () => setNow(Date.now());
    const timer = window.setInterval(refreshDay, 60_000);
    window.addEventListener('focus', refreshDay);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshDay); };
  }, []);
  const focusHeading = () => requestAnimationFrame(() => heading.current?.focus());

  async function downloadDeadline(item: Opportunity) {
    const request = ++exportGeneration.current;
    setExporting(item.id); setMessage('');
    let objectUrl: string | null = null;
    try {
      const calendar = await buildOpportunityCalendar(item);
      if (request !== exportGeneration.current) return;
      const latest = readOpportunityStore(storageKey);
      const current = latest.store.opportunities.find(entry => entry.id === item.id);
      if (latest.error || !current || current.revision !== item.revision || current.deadline !== item.deadline
        || current.deadlineTime !== item.deadlineTime || current.deadlineUtcOffset !== item.deadlineUtcOffset
        || current.title !== item.title || current.url !== item.url) {
        setMessage('The opportunity changed or could not be read. Review it and try the download again.');
        return;
      }
      objectUrl = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `cf-tracker-deadline-${item.deadline}.ics`;
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); }
      setMessage('Calendar file prepared. Import it into your calendar to choose any alerts.');
    } catch {
      if (request === exportGeneration.current) setMessage('The calendar file could not be prepared in this browser.');
    } finally {
      if (objectUrl) { const created = objectUrl; window.setTimeout(() => URL.revokeObjectURL(created), 1000); }
      if (request === exportGeneration.current) setExporting(null);
    }
  }

  function changeItem(id: string, revision: number, change: (item: Opportunity) => Opportunity | null): boolean {
    const saved = update(current => {
      const item = current.opportunities.find(entry => entry.id === id);
      if (!item || item.revision !== revision || item.revision >= Number.MAX_SAFE_INTEGER) return null;
      const next = change(item);
      return { ...current, opportunities: next
        ? current.opportunities.map(entry => entry.id === id ? { ...next, revision: revision + 1 } : entry)
        : current.opportunities.filter(entry => entry.id !== id) };
    });
    if (saved) setMessage('Plan saved in this browser.');
    return saved;
  }

  function saveDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const item = createOpportunity(draft.id ?? newId(), draft.title, draft.url, draft.deadline, draft.topicId, draft.deadlineTime, draft.deadlineUtcOffset);
    if (!item) { setMessage('Enter a title, an HTTPS link on a listed organizer domain, and a valid optional deadline.'); return; }
    const existing = store.opportunities.find(entry => entry.id === draft.id);
    if (existing && existing.url !== item.url && (existing.steps.length || existing.receipt)
      && !window.confirm('Changing the competition link clears its checklist and recorded prize. Continue?')) return;
    const saved = draft.id ? changeItem(draft.id, draft.revision, current => ({ ...current, title: item.title, url: item.url,
      deadline: item.deadline, deadlineTime: item.deadlineTime, deadlineUtcOffset: item.deadlineUtcOffset,
      topicId: item.topicId, ...(current.url !== item.url ? { steps: [], receipt: null } : {}) }))
      : update(current => current.opportunities.length >= 20 || current.opportunities.some(entry => entry.url === item.url)
        ? null : { ...current, opportunities: [...current.opportunities, item] });
    if (saved) { setDraft(null); setMessage('Plan saved in this browser.'); focusHeading(); }
  }

  function saveReceipt(event: FormEvent) {
    event.preventDefault();
    if (!receiptDraft) return;
    const amount = parsePrizeAmount(receiptDraft.amount);
    if (amount === null) { setMessage('Enter a positive amount with up to two decimal places.'); return; }
    const saved = changeItem(receiptDraft.id, receiptDraft.revision, item => ({ ...item,
      receipt: { currency: receiptDraft.currency, minorUnits: amount } }));
    if (saved) { setReceiptDraft(null); focusHeading(); }
  }

  return <section aria-labelledby="opportunity-planner-title" className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <div>
      <h3 ref={heading} id="opportunity-planner-title" tabIndex={-1} className="scroll-mt-24 font-display text-xl font-semibold">Competition opportunities</h3>
      <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">Find competitions, check the organizer’s rules, and plan an entry. Some events offer prizes. Eligibility and payment are never guaranteed.</p>
    </div>
    <nav aria-label="Competition directories" className="flex flex-wrap gap-x-4 gap-y-1">
      {directories.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2">{name} (opens new tab)</a>)}
    </nav>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">Plans and any prize amounts you record stay in this browser for the selected profile. Amounts are self-reported. Check deadlines and terms on the organizer’s site.</p>
    {error && <div role="alert" className="space-y-2 text-sm"><p>{error}</p><button type="button" className={button} onClick={reload}>Retry opportunity storage</button></div>}
    <OpportunityBackupPanel profile={profile} storageKey={storageKey} store={store} blocked={!!error} update={update} reload={reload} />
    {message && <p role="status" className="text-sm">{message}</p>}
    {!draft && <button type="button" className={button} disabled={!!error || store.opportunities.length >= 20}
      onClick={() => { setMessage(''); setDraft({ id: null, revision: 0, title: '', url: '', deadline: '', deadlineTime: '', deadlineUtcOffset: '', topicId: null }); }}>Add an opportunity</button>}
    {store.opportunities.length >= 20 && <p className="text-sm">Remove a plan to add another.</p>}
    {draft && <form onSubmit={saveDraft} className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
      <h4 className="font-semibold">{draft.id ? 'Edit opportunity' : 'New opportunity'}</h4>
      <label className="block text-sm">Competition name<input ref={titleInput} className={field} required maxLength={120} value={draft.title}
        onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
      <label className="block text-sm">Official competition link<input className={field} type="url" required maxLength={1000} value={draft.url}
        onChange={event => setDraft({ ...draft, url: event.target.value })} /></label>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Use a link on codeforces.com, devpost.com or icpc.global.</p>
      <label className="block text-sm">Deadline date (optional)<input className={field} type="date" min="1900-01-01" max="9999-12-31" value={draft.deadline}
        onChange={event => setDraft({ ...draft, deadline: event.target.value,
          ...(!event.target.value ? { deadlineTime: '', deadlineUtcOffset: '' } : {}) })} /></label>
      {draft.deadline && <div className="space-y-2">
        <label className="block text-sm">Organizer time (optional)<input className={field} type="time" value={draft.deadlineTime}
          onChange={event => setDraft({ ...draft, deadlineTime: event.target.value })} /></label>
        <label className="block text-sm">Organizer UTC offset (optional)<input className={field} type="text" maxLength={6} placeholder="+05:30"
          value={draft.deadlineUtcOffset} onChange={event => setDraft({ ...draft, deadlineUtcOffset: event.target.value })} /></label>
        <p className="text-xs text-[rgb(var(--muted-foreground))]">Enter both the organizer’s time and its fixed UTC offset, for example 17:00 and +05:30. Leave both blank for a date-only deadline.</p>
        {(draft.deadlineTime || draft.deadlineUtcOffset) && <button type="button" className={button}
          onClick={() => setDraft({ ...draft, deadlineTime: '', deadlineUtcOffset: '' })}>Use date only</button>}
        {!validDeadlineDetails(draft.deadline, draft.deadlineTime, draft.deadlineUtcOffset) && <p role="alert" className="text-sm">Enter a valid time and UTC offset from −14:00 to +14:00, such as +05:30.</p>}
      </div>}
      <label className="block text-sm">Study focus (optional)<select className={field} value={draft.topicId ?? ''}
        onChange={event => setDraft({ ...draft, topicId: event.target.value || null })}>
        <option value="">No study focus</option>{PRACTICE_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
      </select></label>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Choose a topic you want to practice for this event. Check the organizer’s requirements separately.</p>
      <div className="flex flex-wrap gap-2"><button type="submit" className={button} disabled={!!error || !opportunityUrl(draft.url.trim()) || !validDeadlineDetails(draft.deadline, draft.deadlineTime, draft.deadlineUtcOffset)}>Save opportunity</button>
        <button type="button" className={button} onClick={() => { setDraft(null); setMessage(''); focusHeading(); }}>Cancel edit</button></div>
    </form>}
    {!store.opportunities.length && !error && <p className="text-sm">No saved opportunities yet. Browse a directory, then add a competition to plan your entry.</p>}
    <ul className="space-y-3" aria-label="Saved opportunities">
      {store.opportunities.map(item => <li key={item.id} className="space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
        <h4 className="font-semibold">{item.title}</h4>
        <p className="text-sm">{item.deadline ? `${item.deadlineTime ? 'Deadline' : 'Deadline date'} ${deadlineDescription(item)}${!isDeadlineUpcoming(item, now, today) ? ' (past deadline)' : ''}` : 'No deadline recorded'}</p>
        {item.deadline && <p className="text-xs text-[rgb(var(--muted-foreground))]">{item.deadlineTime ? 'Calendar downloads convert your entered time and offset to UTC.' : 'Calendar downloads use an all-day date. Confirm the exact time and time zone with the organizer.'}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-[rgb(var(--primary))] underline focus-visible:outline-2">Open official link (opens new tab)</a>
          {item.deadline && <button type="button" className={button} disabled={exporting !== null}
            aria-label={`Download deadline for ${item.title} (.ics)`} onClick={() => void downloadDeadline(item)}>Download deadline (.ics)</button>}
          {item.topicId && onOpenTopic && <button type="button" className={button} onClick={() => onOpenTopic(item.topicId!)}>
            Study {PRACTICE_TOPICS.find(topic => topic.id === item.topicId)?.title}</button>}
        </div>
        <fieldset className="space-y-1"><legend className="text-sm font-medium">Entry checklist</legend>
          {OPPORTUNITY_STEPS.map(step => <label key={step} className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={item.steps.includes(step)} disabled={!!error || (step === 'submission' && !!item.receipt)}
              onChange={() => changeItem(item.id, item.revision, current => ({ ...current, steps: current.steps.includes(step)
                ? current.steps.filter(value => value !== step) : [...current.steps, step] }))} />{stepLabels[step]}</label>)}
        </fieldset>
        {item.receipt && <p className="text-sm">Prize received (self-reported) {item.receipt.currency} {formatPrizeAmount(item.receipt.minorUnits)}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={!!error || !!draft} onClick={() => { setDraft({ id: item.id, revision: item.revision,
            title: item.title, url: item.url, deadline: item.deadline, deadlineTime: item.deadlineTime ?? '', deadlineUtcOffset: item.deadlineUtcOffset ?? '', topicId: item.topicId ?? null }); setMessage(''); }}>Edit opportunity</button>
          {item.steps.includes('submission') && <button type="button" className={button} disabled={!!error || !!receiptDraft} onClick={() => {
            setReceiptDraft({ id: item.id, revision: item.revision, currency: item.receipt?.currency ?? 'INR',
              amount: item.receipt ? formatPrizeAmount(item.receipt.minorUnits) : '' }); setMessage('');
          }}> {item.receipt ? 'Edit received prize' : 'Record received prize'}</button>}
          {item.receipt && <button type="button" className={button} disabled={!!error} onClick={() => {
            if (window.confirm('Remove this recorded prize amount?')) changeItem(item.id, item.revision, current => ({ ...current, receipt: null }));
          }}>Remove prize record</button>}
          <button type="button" className={button} disabled={!!error} onClick={() => {
            if (window.confirm('Delete this local opportunity and its recorded prize?') && changeItem(item.id, item.revision, () => null)) {
              if (draft?.id === item.id) setDraft(null);
              if (receiptDraft?.id === item.id) setReceiptDraft(null);
            }
          }}>Delete opportunity</button>
        </div>
        {receiptDraft?.id === item.id && <form onSubmit={saveReceipt} className="space-y-2">
          <p className="text-sm">Record only a prize you have actually received.</p>
          <label className="block text-sm">Currency<select className={field} value={receiptDraft.currency}
            onChange={event => setReceiptDraft({ ...receiptDraft, currency: event.target.value as PrizeCurrency })}>
            {PRIZE_CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></label>
          <label className="block text-sm">Amount received<input ref={amountInput} className={field} inputMode="decimal" required value={receiptDraft.amount}
            onChange={event => setReceiptDraft({ ...receiptDraft, amount: event.target.value })} /></label>
          <div className="flex flex-wrap gap-2"><button type="submit" className={button} disabled={!!error || parsePrizeAmount(receiptDraft.amount) === null}>Save prize record</button>
            <button type="button" className={button} onClick={() => { setReceiptDraft(null); focusHeading(); }}>Cancel prize record</button></div>
        </form>}
      </li>)}
    </ul>
  </section>;
}

export function OpportunityPlanner({ accountId, handle, onOpenTopic }: { accountId: string | null; handle: string; onOpenTopic?: (id: string) => void }) {
  const key = opportunityStorageKey(accountId, handle);
  return <Planner key={key} storageKey={key} profile={{ accountId, handle }} onOpenTopic={onOpenTopic} />;
}
