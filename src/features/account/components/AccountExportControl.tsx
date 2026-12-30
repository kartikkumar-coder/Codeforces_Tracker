import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { downloadJSON } from '@/shared/lib/utils';
import { useAccountStore } from '@/shared/state/accountStore';

function ExportForm({ accountId }: { accountId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  useEffect(() => {
    if (expanded && !pending) passwordInput.current?.focus();
    else if (!expanded && restoreFocus.current) { restoreFocus.current = false; trigger.current?.focus(); }
  }, [expanded, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || !password) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    setPending(true); setMessage(''); setFailed(false);
    try {
      const response = await fetch('/api/auth/export-account', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Account-Id': accountId },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        if (response.status === 413) throw new Error('large');
        if (response.status === 429) throw new Error('rate');
        if (response.status === 401 || response.status === 403 || response.status === 412) throw new Error('auth');
        throw new Error('unavailable');
      }
      const result: unknown = await response.json();
      if (!result || typeof result !== 'object' || !('version' in result) || result.version !== 1 || !('data' in result)) throw new Error('unavailable');
      if (controller.signal.aborted || useAccountStore.getState().account?.id !== accountId) return;
      downloadJSON(result, `cf-tracker-account-${new Date().toISOString().slice(0, 10)}.json`);
      setMessage('Account data download started. Keep the file private.');
    } catch (error) {
      if (active.current !== controller) return;
      const reason = error instanceof Error ? error.message : '';
      setFailed(true);
      setMessage(reason === 'large' ? 'This account exceeds the download limit. Use individual exports or contact support.'
        : reason === 'rate' ? 'Too many attempts. Try again later.'
        : reason === 'auth' ? 'Check your password and sign-in, then try again.'
        : 'The download could not be completed. Try again.');
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) { active.current = null; setPassword(''); setPending(false); }
    }
  }

  return <section aria-labelledby="account-export-title" className="space-y-3">
    <h4 id="account-export-title" className="font-medium">Download account data</h4>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Download your account-owned server data, including synced training and support conversations.
      This excludes browser-only data, credentials, security tokens and provider records. Downloads are limited to 4 MiB,
      500 records per category and 15 training snapshots.</p>
    {!expanded ? <Button ref={trigger} type="button" variant="outline" onClick={() => { setMessage(''); setExpanded(true); }}>Download account data</Button> :
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm font-medium">Current password
          <input ref={passwordInput} type="password" autoComplete="current-password" maxLength={256} required value={password}
            disabled={pending} onChange={event => setPassword(event.target.value)}
            className="mt-1 block min-h-11 w-full max-w-md rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3" />
        </label>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending || !password}>{pending ? 'Preparing download…' : 'Download JSON'}</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => {
            restoreFocus.current = true; setExpanded(false); setPassword(''); setMessage('');
          }}>Cancel</Button>
        </div>
      </form>}
    {message && <p role={failed ? 'alert' : 'status'} className="text-sm">{message}</p>}
    {failed && <a className="text-sm underline" href="/support">Get help with account data</a>}
  </section>;
}

export function AccountExportControl() {
  const accountId = useAccountStore(state => state.account?.id ?? null);
  return accountId ? <ExportForm key={accountId} accountId={accountId} /> : null;
}
