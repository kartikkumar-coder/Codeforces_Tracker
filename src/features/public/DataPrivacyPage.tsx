import { useEffect, useRef } from 'react';
import { PublicLink } from '@/features/public/PublicLink';
import { openAuthDialog } from '@/shared/events/authDialogEvents';

interface DataPrivacyPageProps {
  onNavigate: (page: string) => void;
  signedIn: boolean;
}

/** Explain the data flows available in the workspace before asking for an account. */
export function DataPrivacyPage({ onNavigate, signedIn }: DataPrivacyPageProps) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);

  return (
    <article className="public-information" aria-labelledby="data-privacy-title">
      <PublicLink className="public-back-link" href="/" destination="search" onNavigate={onNavigate}>Back to home</PublicLink>
      <h1 id="data-privacy-title" ref={title} tabIndex={-1}>Data and privacy</h1>
      <p className="public-information-intro">Understand what stays in this browser, what can sync, and which services receive requests.</p>
      <div className="public-information-sections">
        <section>
          <h2>Browser storage</h2>
          <p>Practice can save plans, reviews, journal entries and preferences in this browser. Diagnostic answers, coding lab drafts, competition opportunity plans and any prize amounts you enter remain local. Lab code can be downloaded separately. Clearing browser storage can remove local progress. Practice backups cover supported training data and exclude these local records.</p>
          <PublicLink className="public-back-link" href="/practice" destination="practice" onNavigate={onNavigate}>Open Practice</PublicLink>
        </section>
        <section>
          <h2>Accounts and sync</h2>
          <p>An account uses your email and password for sign-in and recovery. Practice sync is optional. When enabled for a profile, it sends the training snapshot, including journal entries, to your account. Turning sync off keeps the existing server copy until you delete it through the sync controls.</p>
          {signedIn
            ? <PublicLink className="public-back-link" href="/settings" destination="settings" onNavigate={onNavigate}>Open settings</PublicLink>
            : <button type="button" className="public-action public-action--secondary" onClick={openAuthDialog}>Sign in to your account</button>}
        </section>
        <section>
          <h2>Codeforces and external services</h2>
          <p>Profile lookups and problem data use Codeforces. The information available through Codeforces depends on its own visibility rules. Opening a statement may request its public URL from a statement archive or reader. Running code downloads language tools from public CDN services. The runtime runs in an isolated browser frame with network access limited to those services.</p>
          <p>External services and hosting infrastructure may receive network information under their own policies.</p>
          <p>Optional anonymous page performance diagnostics and separate Practice readiness measurements can be enabled in Settings. Practice measurements send a duration, outcome and broad screen-size category. They exclude saved plans, account identifiers, handles, code and journal text.</p>
          <p>Separate optional Practice catalog diagnostics include first-page size, parse and request times, cache status and failures. They exclude topics, handles and account identifiers.</p>
        </section>
        <section>
          <h2>Feedback and payments</h2>
          <p>Feedback is voluntary. The form sends your selections, optional message and consent. Avoid including passwords, code or personal information. The feedback record does not include your account or handle.</p>
          <p>Feedback records become eligible for cleanup after 90 UTC days. Short-lived hashed submission receipts help prevent duplicate retries and become eligible for cleanup after 24 hours. Scheduled cleanup can lag.</p>
          <p>Guests can separately opt in to first-session measurement. When enabled, the app sends a random session token and start, completion or removal events. It omits account details, handles, code and journal text. The server stores a token hash and event timing for up to 30 days, subject to scheduled cleanup. You can stop and request removal from the same browser tab.</p>
          <p>Guests may also choose to group a measured start by a fixed public page category, such as a lesson or home. The app can use a same-site lesson link to identify the category locally. It does not send URLs, queries or referrers.</p>
          <p>An optional Practice guidance study may randomly show guests one of two previews after consent. It records a hashed random token, assignment time, variant and whether the ready preview was shown, a full plan started or completed, or guidance was reported confusing within four hours. It excludes account details, handles, code and journals. Study records become eligible for cleanup after 35 days, subject to scheduled cleanup. Withdraw from the study in the same browser tab to clear its outcomes.</p>
          <p>If an optional paid report is offered, checkout is hosted by Stripe. The app records payment status and account association to provide access. Payment providers and hosting services may retain their own records.</p>
        </section>
        <section>
          <h2>Manage your data</h2>
          <p>Use Practice sync controls to remove a synced training copy. Signed-in users can download account-owned server data or delete their CF Tracker account from Settings after confirming their password. The download excludes credentials, browser-only data and provider-held records and has size limits. Browser-local data can remain on this device. Settings also includes cache controls and a download of the viewed Codeforces profile.</p>
          <a className="public-back-link" href="/settings#data">Open data controls</a>
          <p>Payment restriction and dispute references can remain for reconciliation. Hashed sign-in and recovery security counters become eligible for cleanup after 24 hours. Scheduled cleanup can lag. Provider records, infrastructure logs and backups follow separate retention policies.</p>
          <p>The Send feedback button in the header accepts product reports and does not provide a reply channel.</p>
          <PublicLink className="public-back-link" href="/support" destination="support" onNavigate={onNavigate}>Get help and support</PublicLink>
        </section>
      </div>
    </article>
  );
}
