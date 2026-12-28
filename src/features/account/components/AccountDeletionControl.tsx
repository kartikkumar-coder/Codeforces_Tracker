import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { useAccountStore } from '@/shared/state/accountStore';

/** Delete only the account displayed when the person confirmed the request. */
async function requestDeletion(accountId: string, password: string, confirmation: string): Promise<number> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch('/api/auth/delete-account', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-Account-Id': accountId },
      body: JSON.stringify({ password, confirmation }),
    });
    return response.status;
  } finally {
    window.clearTimeout(timeout);
  }
}

function DeleteForm({ accountId, onDeleted }: { accountId: string; onDeleted: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const inFlight = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const focusAfterClose = useRef(false);

  useEffect(() => {
    if (expanded || error) passwordInput.current?.focus();
    else if (focusAfterClose.current) {
      focusAfterClose.current = false;
      trigger.current?.focus();
    }
  }, [expanded, error, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !password || confirmation !== 'DELETE') return;
    inFlight.current = true;
    setPending(true);
    setError('');
    setConflict(false);
    try {
      const status = await requestDeletion(accountId, password, confirmation);
      if (status === 204) {
        // A response from an old account must never clear a newer sign-in.
        const store = useAccountStore.getState();
        if (store.account?.id === accountId) {
          onDeleted();
          store.clearAccount();
          window.dispatchEvent(new Event('cf-tracker:account-deleted'));
        }
      } else if (status === 403) setError('The current password is incorrect.');
      else if (status === 429) setError('Too many attempts. Wait before trying again.');
      else if (status === 409) {
        setConflict(true);
        setError('A checkout is pending or your session changed. Check report access on Pricing or sign in again.');
      }
      else if (status === 401 || status === 412) setError('Your sign-in changed. Sign in again before deleting.');
      else setError('Deletion could not be confirmed. Check your sign-in before trying again.');
    } catch {
      setError('Deletion could not be confirmed. Check your sign-in before trying again.');
    } finally {
      inFlight.current = false;
      setPassword('');
      setPending(false);
    }
  }

  return <section aria-labelledby="account-delete-title" className="space-y-3 border-t border-[rgb(var(--card-border))] pt-4">
    <h4 id="account-delete-title" className="font-medium text-[rgb(var(--foreground))]">Delete account</h4>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Permanently remove your CF Tracker account and its account-owned server data.
      Paid report access will end. This does not issue a refund or delete your Codeforces account.
      Payment restriction and dispute references, temporary hashed security counters, provider records, logs and backups
      may remain under separate retention policies. Browser-only drafts and settings can remain on this device.</p>
    {!expanded ? <Button ref={trigger} type="button" variant="outline" onClick={() => setExpanded(true)}>Delete account</Button> :
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm font-medium">Current password
          <input ref={passwordInput} type="password" autoComplete="current-password" required maxLength={256} value={password}
            onChange={event => setPassword(event.target.value)} disabled={pending}
            className="mt-1 block min-h-11 w-full max-w-md rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3" />
        </label>
        <label className="block text-sm font-medium">Type DELETE to confirm
          <input required autoComplete="off" spellCheck={false} maxLength={6} value={confirmation}
            onChange={event => setConfirmation(event.target.value)} disabled={pending}
            className="mt-1 block min-h-11 w-full max-w-md rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3" />
        </label>
        {error && <div className="space-y-1">
          <p role="alert" className="text-sm">{error}</p>
          {conflict && <a className="underline" href="/pricing">Check Pricing</a>}
        </div>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="destructive" disabled={pending || !password || confirmation !== 'DELETE'}>
            {pending ? 'Deleting…' : 'Permanently delete account'}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => {
            focusAfterClose.current = true;
            setExpanded(false); setPassword(''); setConfirmation(''); setError(''); setConflict(false);
          }}>Cancel</Button>
        </div>
      </form>}
    <a className="text-sm underline" href="/support">Help with account or payment issues</a>
  </section>;
}

export function AccountDeletionControl() {
  const accountId = useAccountStore(state => state.account?.id ?? null);
  const [deleted, setDeleted] = useState(false);
  useEffect(() => useAccountStore.subscribe((state, previous) => {
    if (state.account && state.account.id !== previous.account?.id) setDeleted(false);
  }), []);
  if (!accountId) return deleted ? <p role="status">Your CF Tracker account was deleted.</p> : null;
  return <DeleteForm key={accountId} accountId={accountId} onDeleted={() => setDeleted(true)} />;
}
