import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { Card } from '@/shared/components/ui/Card';
import { Input } from '@/shared/components/ui/Input';
import { cfApi } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';

/** Recovery tokens stay in memory and never enter request URLs or local storage. */
export function ResetPassword() {
  const [token, setToken] = useState(() => window.location.hash.match(/^#token=([A-Za-z0-9_-]{43})$/)?.[1] ?? '');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    const readLink = () => {
      if (!window.location.hash) return;
      generation.current += 1;
      setToken(window.location.hash.match(/^#token=([A-Za-z0-9_-]{43})$/)?.[1] ?? '');
      setPassword('');
      setConfirmation('');
      setError(null);
      setComplete(false);
      setBusy(false);
      window.history.replaceState(null, '', window.location.pathname);
    };
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !token) return;
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    const current = generation.current;
    try {
      await cfApi.resetPassword(token, password);
      if (current !== generation.current) return;
      setPassword('');
      setConfirmation('');
      setComplete(true);
    } catch (err) {
      if (current === generation.current) setError(toApiError(err).message);
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center p-4 bg-[rgb(var(--background))] text-[rgb(var(--foreground))]">
      <Card variant="glass-strong" padding="lg" className="w-full max-w-md space-y-4">
        <h1 className="text-2xl font-semibold">Reset your password</h1>
        {complete ? <p role="status">Password updated. All existing sessions have been signed out.</p>
          : !token ? <p role="alert">This link is missing or invalid. Request a new reset link from the sign-in screen.</p>
          : <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-[rgb(var(--muted-foreground))]">Choose a new password with at least 8 characters.</p>
            <Input id="reset-password" label="New password" type="password" autoComplete="new-password"
              required minLength={8} maxLength={256} value={password} onChange={e => setPassword(e.target.value)} />
            <Input id="reset-confirmation" label="Confirm new password" type="password" autoComplete="new-password"
              required minLength={8} maxLength={256} value={confirmation} onChange={e => setConfirmation(e.target.value)} />
            {error && <p role="alert" className="text-[rgb(var(--destructive))]">{error}</p>}
            <Button type="submit" fullWidth loading={busy}>Update password</Button>
          </form>}
        <a href="/?signin=1" className="text-sm text-[rgb(var(--primary))] underline">Return to sign in</a>
      </Card>
    </main>
  );
}
