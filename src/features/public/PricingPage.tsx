import { useEffect, useRef, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { PublicLink } from '@/features/public/PublicLink';
import { openAuthDialog } from '@/shared/events/authDialogEvents';

interface PricingPageProps {
  onNavigate: (page: string) => void;
  accountAvailable?: boolean;
  workspaceAvailable?: boolean;
  /** An independently availability-gated billing offer, supplied by the app. */
  offer?: ReactNode;
}

const freeFeatures = [
  'Guided lessons and topic-based problem practice',
  'Daily plans, review scheduling and a mistake journal',
  'Codeforces profile lookup and activity analysis',
  'Optional account sync for supported training data',
];

export function PricingPage({ onNavigate, accountAvailable = false, workspaceAvailable = false, offer }: PricingPageProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="public-pricing">
      <PublicLink className="public-back-link" href={workspaceAvailable ? '/overview' : '/'} destination={workspaceAvailable ? 'overview' : 'search'} onNavigate={onNavigate}>
        {workspaceAvailable ? 'Back to workspace' : 'Back to home'}
      </PublicLink>
      <h1 ref={titleRef} tabIndex={-1}>Simple pricing</h1>
      <p className="public-pricing-intro">Explore the learning workspace for free. You can start Practice without creating an account.</p>
      <div className="public-pricing-grid">
        <section className="public-plan" aria-labelledby="free-plan-title">
          <h2 id="free-plan-title">Free</h2>
          <p className="public-plan-price">$0 <span>to use</span></p>
          <ul>{freeFeatures.map(feature => <li key={feature}><Check size={18} aria-hidden="true" /><span>{feature}</span></li>)}</ul>
          <PublicLink className="public-action public-action--primary" href="/practice" destination="practice" onNavigate={onNavigate}>
            Open free Practice
          </PublicLink>
        </section>
        <section className="public-plan-details" aria-labelledby="account-details-title">
          <h2 id="account-details-title">When you need an account</h2>
          <p>Practice can save progress in this browser. Sign in to enable optional training sync and save your account practice queue.</p>
          <p>Training sync is opt-in. Diagnostic answers and insight preferences stay in this browser.</p>
          {!accountAvailable && <button type="button" className="public-action public-action--secondary" onClick={openAuthDialog}>Sign in to your account</button>}
        </section>
        <section className="public-plan-details" aria-labelledby="example-report-title">
          <h2 id="example-report-title">Explore a Practice report</h2>
          <p>The optional report generates a four-week plan from synced records and includes a calendar file. New purchases are available only when an offer is shown below.</p>
          <p>For free, use Practice to choose topics and reviews, then fill in the worksheet yourself. No account or purchase is needed.</p>
          <a className="public-action public-action--secondary" href="/examples/practice-report-sample.html">
            View example report
          </a>
          <a className="public-action public-action--secondary" href="/examples/practice-plan-worksheet.md" download>
            Download free planning worksheet
          </a>
        </section>
        {offer}
      </div>
      <PublicLink className="public-back-link" href="/support" destination="support" onNavigate={onNavigate}>Get help with pricing or a report</PublicLink>
    </div>
  );
}
