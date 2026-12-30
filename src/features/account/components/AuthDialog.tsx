import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Loader2, UserPlus, X } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { Card } from '@/shared/components/ui/Card';
import { Input } from '@/shared/components/ui/Input';
import { useAccountStore } from '@/shared/state/accountStore';
import { onOpenAuthDialog } from '@/shared/events/authDialogEvents';
import { cfApi } from '@/shared/api/api';

type AuthMode = 'signin' | 'signup' | 'forgot';

function describeAuthError(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'Could not complete that request. Please try again.';
}

export function AuthDialog({ initiallyOpen = false, takeInitialOpener }: {
  initiallyOpen?: boolean; takeInitialOpener?: () => HTMLElement | null;
} = {}) {
  const [open, setOpen] = useState(() => initiallyOpen || new URLSearchParams(window.location.search).get('signin') === '1');
  const initialOpenerRef = useRef(takeInitialOpener);
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const sentRef = useRef<HTMLParagraphElement>(null);
  const signInTabRef = useRef<HTMLButtonElement>(null);
  const signUpTabRef = useRef<HTMLButtonElement>(null);
  const isSignUp = mode === 'signup';
  const isForgot = mode === 'forgot';
  const registerAccount = useAccountStore((state) => state.registerAccount);
  const loginAccount = useAccountStore((state) => state.loginAccount);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('signin') === '1') {
      params.delete('signin');
      const query = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
    }
    return onOpenAuthDialog(() => {
      setOpen(true);
      setMode('signin');
      setPassword('');
      setSent(false);
      setError(null);
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const opener = initialOpenerRef.current?.() ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    initialOpenerRef.current = undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      ));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  useEffect(() => {
    if (open) emailRef.current?.focus();
  }, [open, isForgot]);

  useEffect(() => {
    if (open && sent && isForgot) sentRef.current?.focus();
  }, [open, sent, isForgot]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      if (isForgot) {
        await cfApi.requestPasswordReset(email.trim());
        setSent(true);
        return;
      } else if (isSignUp) {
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
    if (nextMode === mode) return;
    setMode(nextMode);
    setError(null);
    setPassword('');
    setSent(false);
  };

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'signin' : event.key === 'End' ? 'signup' : isSignUp ? 'signin' : 'signup';
    switchMode(next);
    (next === 'signin' ? signInTabRef : signUpTabRef).current?.focus();
  };

  return createPortal(
    <div
      ref={dialogRef}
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
              {isForgot ? 'Reset your password' : isSignUp ? 'Create your account' : 'Sign in'}
            </h2>
            <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
              {isForgot ? 'Enter your account email to request a reset link.' : isSignUp
                ? 'An account keeps your saved handles and preferences on every device.'
                : 'Sign in to pick up your saved handles and preferences.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close account dialog"
            className="grid min-h-11 min-w-11 place-items-center rounded-xl text-[rgb(var(--muted-foreground))] transition-colors hover:bg-[rgb(var(--muted))] hover:text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isForgot && <div className="mb-4 flex gap-2" role="tablist" aria-label="Account action" onKeyDown={onTabKeyDown}>
          <button
            ref={signInTabRef}
            id="account-signin-tab"
            aria-controls="account-action-panel"
            tabIndex={isSignUp ? -1 : 0}
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            onClick={() => switchMode('signin')}
            className={`min-h-11 flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] ${
              isSignUp
                ? 'text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))]'
                : 'bg-[rgb(var(--primary-action))] text-white'
            }`}
          >
            Sign in
          </button>
          <button
            ref={signUpTabRef}
            id="account-signup-tab"
            aria-controls="account-action-panel"
            tabIndex={isSignUp ? 0 : -1}
            type="button"
            role="tab"
            aria-selected={isSignUp}
            onClick={() => switchMode('signup')}
            className={`min-h-11 flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] ${
              isSignUp
                ? 'bg-[rgb(var(--primary-action))] text-white'
                : 'text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))]'
            }`}
          >
            Sign up
          </button>
        </div>}

        <div id="account-action-panel" role={!isForgot ? 'tabpanel' : undefined}
          aria-labelledby={!isForgot ? (isSignUp ? 'account-signup-tab' : 'account-signin-tab') : undefined}>
        {sent && isForgot ? <p ref={sentRef} role="status" tabIndex={-1} className="mb-4 text-sm">
          If an account exists for that email, a reset link has been sent. Check your inbox and spam folder.
        </p> : <form onSubmit={handleSubmit} className="space-y-4">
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

          {!isForgot && <Input
            id="account-password"
            label="Password"
            type="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
          />}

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
            {isForgot ? 'Send reset link' : isSignUp ? 'Create account' : 'Sign in'}
          </Button>
        </form>}
        {mode === 'signin' && <button type="button" onClick={() => switchMode('forgot')}
          className="mt-4 text-sm text-[rgb(var(--primary))] underline">Forgot password?</button>}
        {isForgot && <button type="button" onClick={() => switchMode('signin')}
          className="mt-4 text-sm text-[rgb(var(--primary))] underline">Back to sign in</button>}
        </div>
      </Card>
    </div>,
    document.body
  );
}
