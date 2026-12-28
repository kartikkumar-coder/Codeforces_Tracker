import { useEffect, useRef } from 'react';
import { BookOpen, ClipboardCheck, ListChecks, Search } from 'lucide-react';
import { PublicLink } from '@/features/public/PublicLink';

interface PublicLandingProps {
  onNavigate: (page: string) => void;
}

const sessionSteps = [
  { title: 'Study the technique', detail: 'Read a guided explanation of prefix sums.', icon: BookOpen },
  { title: 'Solve a problem', detail: 'Choose a matching Codeforces problem and work in the editor.', icon: ListChecks },
  { title: 'Review what you learned', detail: 'Schedule a recall review and record mistakes.', icon: ClipboardCheck },
];

export function PublicLanding({ onNavigate }: PublicLandingProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!window.location.hash && !new URLSearchParams(window.location.search).has('signin')) {
      titleRef.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <section className="public-landing" aria-labelledby="public-landing-title">
      <div className="public-hero-copy">
        <p className="public-kicker">Codeforces learning workspace</p>
        <h1 ref={titleRef} tabIndex={-1} id="public-landing-title">Build a better practice routine.</h1>
        <p className="public-hero-description">
          Learn competitive programming techniques, solve matching problems and revisit what you missed. Start without an account.
        </p>
        <div className="public-actions">
          <a className="public-action public-action--primary" href="/topics/implementation/">Read the first lesson</a>
          <PublicLink className="public-action public-action--secondary" href="/practice" destination="practice" onNavigate={onNavigate}>
            Open free Practice
          </PublicLink>
        </div>
        <p className="public-first-lesson-note">Start with Implementation, a worked example and a quick reasoning check.</p>
        <div className="public-hero-links">
          <a className="public-profile-link" href="#profile-discovery">
            <Search size={16} aria-hidden="true" /> Look up a Codeforces profile
          </a>
          <a className="public-profile-link" href="/topics/">Browse topic lessons</a>
          <a className="public-profile-link" href="/topics/#start-here">New to competitive programming? Start here</a>
          <PublicLink className="public-profile-link" href="/pricing" destination="pricing" onNavigate={onNavigate}>View pricing</PublicLink>
        </div>
      </div>
      <section className="public-session" aria-labelledby="public-session-title">
        <div className="public-session-header">
          <span className="public-session-dot" aria-hidden="true" />
          <h2 id="public-session-title">Example learning session</h2>
        </div>
        <ol className="public-session-steps">
          {sessionSteps.map(({ title, detail, icon: Icon }, index) => (
            <li key={title}>
              <span className="public-step-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
              <div><span className="public-step-number">Step {index + 1}</span><strong>{title}</strong><p>{detail}</p></div>
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}
