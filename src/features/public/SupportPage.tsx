import { useEffect, useRef, useState } from 'react';
import { PublicLink } from '@/features/public/PublicLink';
import { loadSupportEmail } from '@/features/public/supportContact';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { useAccountStore } from '@/shared/state/accountStore';
import { SupportConversations } from '@/features/support/SupportConversations';

interface SupportPageProps {
  onNavigate: (page: string) => void;
}

type ContactState = { kind: 'loading' } | { kind: 'ready'; email: string | null } | { kind: 'error' };

/** Public help remains usable even when the contact configuration cannot be read. */
export function SupportPage({ onNavigate }: SupportPageProps) {
  const account = useAccountStore(state => state.account);
  const title = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [contact, setContact] = useState<ContactState>({ kind: 'loading' });
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    void loadSupportEmail(controller.signal).then(email => {
      if (active) setContact({ kind: 'ready', email });
    }).catch(() => {
      if (active) setContact({ kind: 'error' });
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [attempt]);

  return <article className="public-information" aria-labelledby="support-page-title">
    <PublicLink className="public-back-link" href="/" destination="search" onNavigate={onNavigate}>Back to home</PublicLink>
    <h1 id="support-page-title" ref={title} tabIndex={-1}>Help and support</h1>
    <p className="public-information-intro">Find help with your account, Practice sync or a report purchase.</p>
    <div className="public-information-sections">
      {account && <section>
        <p>Signed-in support replies appear in your conversations and notifications. Check here for updates. Replies do not send email.</p>
        <SupportConversations />
      </section>}
      <section>
        <h2>Account recovery</h2>
        <p>Open sign in and choose Forgot password. Enter the email used for your account, then follow the reset link. Check your spam folder if it does not arrive. Reset links expire, so request a new one if needed.</p>
        <button type="button" className="public-action public-action--secondary" onClick={openAuthDialog}>Open sign in</button>
      </section>
      <section>
        <h2>Practice sync</h2>
        <p>Sign in, open Practice and check the account sync controls for the selected profile. Sync is optional and applies to each profile. Keep a local backup before replacing a saved snapshot. Turning sync off can leave a server copy until you remove it in the sync controls.</p>
        <PublicLink className="public-back-link" href="/practice" destination="practice" onNavigate={onNavigate}>Open Practice</PublicLink>
      </section>
      <section>
        <h2>Payments and reports</h2>
        <p>Return to Pricing using the account that made the purchase and check the report status. If payment is pending or a charge appears on your statement, avoid starting another checkout. Payment confirmation can take time. Contact support with the checkout date and any non-sensitive reference if the issue persists.</p>
        <p>Never send passwords, reset links, full card numbers or security codes.</p>
        <PublicLink className="public-back-link" href="/pricing" destination="pricing" onNavigate={onNavigate}>Open Pricing</PublicLink>
      </section>
      <section>
        <h2>Contact support</h2>
        {contact.kind === 'loading' && <p role="status">Checking for a public support address…</p>}
        {contact.kind === 'ready' && (contact.email
          ? <a className="public-back-link" href={`mailto:${contact.email}`}>Email support at {contact.email}</a>
          : <p role="status">A public support email has not been configured. The guidance above is available without signing in.</p>)}
        {contact.kind === 'error' && <>
          <p role="status">The support address could not be checked. You can still use the guidance above.</p>
          <button type="button" className="public-action public-action--secondary" onClick={() => {
            setContact({ kind: 'loading' });
            setAttempt(value => value + 1);
          }}>Retry contact lookup</button>
        </>}
      </section>
    </div>
  </article>;
}
