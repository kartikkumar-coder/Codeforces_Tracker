import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';

const AREAS = [
  ['practice', 'Practice'], ['solve', 'Solve'], ['analytics', 'Analytics'],
  ['account', 'Account or settings'], ['other', 'Other'],
] as const;
const CATEGORIES = [
  ['bug', 'Something did not work'], ['confusing', 'Something was confusing'],
  ['missing', 'Something was missing'], ['other', 'Other'],
] as const;
type Area = typeof AREAS[number][0];
type Category = typeof CATEGORIES[number][0];

/** A voluntary feedback form that never collects the current account or page data. */
export function FeedbackControl() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const operation = useRef<AbortController | null>(null);
  const submission = useRef<{ body: string; token: string } | null>(null);
  const [area, setArea] = useState<Area | ''>('');
  const [category, setCategory] = useState<Category | ''>('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);

  function open() {
    if (sent) {
      submission.current = null;
      setArea(''); setCategory(''); setMessage(''); setConsent(false); setSent(false); setError('');
    }
    dialog.current?.showModal();
  }

  function close() {
    setConsent(false);
    if (operation.current) {
      operation.current.abort();
      operation.current = null;
      setPending(false);
      setError('Delivery could not be confirmed. Your draft is still here.');
    }
    queueMicrotask(() => trigger.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!area || !category || !consent || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setError('');
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const body = JSON.stringify({ area, category, message: message.trim(), consent: true });
      if (submission.current?.body !== body) {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        submission.current = { body, token };
      }
      const response = await fetch('/api/general/feedback', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Feedback-Submission': submission.current.token },
        signal: controller.signal, body,
      });
      if (operation.current !== controller) return;
      if (response.status === 429) {
        setError('Feedback is temporarily at capacity. Please try again later.');
      } else if (!response.ok) {
        setError('Feedback could not be saved. Your draft is still here. Please try again.');
      } else {
        setSent(true);
      }
    } catch {
      if (operation.current === controller) {
        setError('Delivery could not be confirmed. Your draft is still here.');
      }
    } finally {
      window.clearTimeout(timeout);
      if (operation.current === controller) {
        operation.current = null;
        setPending(false);
      }
    }
  }

  return <>
    <Button ref={trigger} type="button" variant="glass" size="sm" className="size-11 shrink-0 p-0"
      aria-label="Send feedback" title="Send feedback" onClick={open}>
      <MessageSquare size={19} aria-hidden="true" />
    </Button>
    <dialog ref={dialog} onClose={close} aria-labelledby="feedback-title"
      className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-[rgb(var(--foreground))] backdrop:bg-black/60">
      <div className="space-y-4">
        <h2 id="feedback-title" className="text-xl font-semibold">Send product feedback</h2>
        {sent ? <div className="space-y-3">
          <p role="status">Thank you. Your feedback was saved for review.</p>
          <button ref={done} type="button" className="workspace-button rounded-lg px-4 py-2"
            onClick={() => dialog.current?.close()}>Done</button>
        </div> : <form onSubmit={submit} className="space-y-4">
          <p className="text-sm">Choose what to share. We store your selections, optional message and UTC day.
            Network addresses are used for rate limiting and are not stored in feedback records.
            Do not include code, passwords or personal information.</p>
          <p className="text-sm">Feedback is anonymous and has no reply channel. For account or payment help,{' '}
            <a className="underline" href="/support" target="_blank" rel="noopener noreferrer">open support in a new tab</a>.
            {' '}Read <a className="underline" href="/privacy" target="_blank" rel="noopener noreferrer">data and privacy in a new tab</a>.
          </p>
          <div>
            <label className="block" htmlFor="feedback-area">Area</label>
            <select id="feedback-area" required disabled={pending} value={area} onChange={event => setArea(event.target.value as Area | '')}
              className="block w-full rounded-lg border bg-transparent p-2">
              <option value="">Choose an area</option>
              {AREAS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label className="block" htmlFor="feedback-category">What happened?</label>
            <select id="feedback-category" required disabled={pending} value={category} onChange={event => setCategory(event.target.value as Category | '')}
              className="block w-full rounded-lg border bg-transparent p-2">
              <option value="">Choose a category</option>
              {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <label className="block">Details (optional)
            <textarea disabled={pending} value={message} maxLength={500} rows={4} onChange={event => setMessage(event.target.value)}
              className="block w-full rounded-lg border bg-transparent p-2" />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required disabled={pending} checked={consent} onChange={event => setConsent(event.target.checked)} />
            <span>I agree to send these fields for product review.</span>
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={pending || !area || !category || !consent}
              className="workspace-button rounded-lg px-4 py-2 disabled:opacity-50">{pending ? 'Sending…' : 'Submit feedback'}</button>
            <button type="button" className="rounded-lg border px-4 py-2" onClick={() => dialog.current?.close()}>Close</button>
          </div>
        </form>}
      </div>
    </dialog>
  </>;
}
