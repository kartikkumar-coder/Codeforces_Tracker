import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Loader2, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAccountStore } from '@/stores/accountStore';
import { onOpenAuthDialog } from '@/components/account/authDialogEvents';

type AuthMode = 'signin' | 'signup';

function describeAuthError(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'Could not complete that request. Please try again.';
}

export function AuthDialog() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const registerAccount = useAccountStore((state) => state.registerAccount);
  const loginAccount = useAccountStore((state) => state.loginAccount);

  useEffect(() => {
    return onOpenAuthDialog(() => {
      setOpen(true);
      setError(null);
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    emailRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const isSignUp = mode === 'signup';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      if (isSignUp) {
        await registerAccount(email.trim(), password);
      } else {
        await loginAccount(email.trim(), password);
      }
      setPassword('');
      setOpen(false);
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

      <Card variant="glass-strong" padding="lg" className="relative max-h-[calc(100dvh_-_2rem)] w-full max-w-sm overflow-y-auto">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-dialog-title" className="text-lg font-semibold text-[rgb(var(--foreground))]">
              {isSignUp ? 'Create your account' : 'Sign in'}
            </h2>
            <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
              {isSignUp
                ? 'An account keeps your saved handles and preferences on every device.'
                : 'Sign in to pick up your saved handles and preferences.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close account dialog"
            className="rounded-xl p-2 text-[rgb(var(--muted-foreground))] transition-colors hover:bg-[rgb(var(--muted))] hover:text-[rgb(var(--foreground))]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mb-4 flex gap-2" role="tablist" aria-label="Account action">
          <button
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            onClick={() => switchMode('signin')}
            className={`flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
              isSignUp
                ? 'text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))]'
                : 'bg-[rgb(var(--primary))] text-white'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignUp}
            onClick={() => switchMode('signup')}
            className={`flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
              isSignUp
                ? 'bg-[rgb(var(--primary))] text-white'
                : 'text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))]'
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            ref={emailRef}
            id="account-email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />

          <Input
            id="account-password"
            label="Password"
            type="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
          />

          {error && (
            <p role="alert" className="text-sm text-[rgb(var(--destructive))]">
              {error}
            </p>
          )}

          <Button type="submit" fullWidth loading={submitting}>
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : isSignUp ? (
              <UserPlus className="w-4 h-4 mr-2" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4 mr-2" aria-hidden="true" />
            )}
            {isSignUp ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>,
    document.body
  );
}
