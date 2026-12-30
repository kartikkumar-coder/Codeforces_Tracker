import { fireEvent, render, screen, act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PublicLanding } from '@/features/public/PublicLanding';
import { PricingPage } from '@/features/public/PricingPage';
import { PublicLink } from '@/features/public/PublicLink';
import { beginnerTopics, topicPath } from '@/features/public/topics/publicTopics';
import { onOpenAuthDialog } from '@/shared/events/authDialogEvents';
import { isPage, pageToPath, pathToPage } from '@/app/navigation';

describe('public entry', () => {
  it('offers a guest learning path and a real pricing route', () => {
    const navigate = vi.fn();
    render(<PublicLanding onNavigate={navigate} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Build a better practice routine.' })).toHaveFocus();
    expect(screen.getByText('Example learning session')).toBeVisible();
    const firstLesson = screen.getByRole('link', { name: 'Read the first lesson' });
    expect(firstLesson).toHaveAttribute('href', topicPath(beginnerTopics()[0].id));
    expect(firstLesson).toHaveClass('public-action--primary');
    expect(screen.getByText(/Implementation, a worked example and a quick reasoning check/)).toBeVisible();
    const practice = screen.getByRole('link', { name: 'Open free Practice' });
    const pricing = screen.getByRole('link', { name: 'View pricing' });
    expect(practice).toHaveAttribute('href', '/practice');
    expect(pricing).toHaveAttribute('href', '/pricing');
    fireEvent.click(practice);
    fireEvent.click(pricing);
    expect(navigate.mock.calls).toEqual([['practice'], ['pricing']]);
    expect(screen.getByRole('link', { name: 'Look up a Codeforces profile' })).toHaveAttribute('href', '#profile-discovery');
    expect(screen.getByRole('link', { name: /New to competitive programming/ })).toHaveAttribute('href', '/topics/#start-here');
  });

  it('preserves native modified link clicks', () => {
    const navigate = vi.fn();
    render(<PublicLink href="/pricing" destination="pricing" onNavigate={navigate}>Pricing</PublicLink>);
    const suppressJsdomNavigation = (event: Event) => event.preventDefault();
    document.addEventListener('click', suppressJsdomNavigation);
    try {
      fireEvent.click(screen.getByRole('link', { name: 'Pricing' }), { ctrlKey: true });
      expect(navigate).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('click', suppressJsdomNavigation);
    }
  });

  it('keeps pricing public and routes both directions', () => {
    expect(isPage('pricing')).toBe(true);
    expect(pageToPath('pricing')).toBe('/pricing');
    expect(pathToPage('/pricing/')).toBe('pricing');
  });
});

describe('pricing', () => {
  it('describes free access without inventing a paid checkout', () => {
    const navigate = vi.fn();
    const auth = vi.fn();
    const unsubscribe = onOpenAuthDialog(auth);
    try {
      render(<PricingPage onNavigate={navigate} />);
      expect(screen.getByRole('heading', { name: 'Simple pricing' })).toHaveFocus();
      expect(screen.getByText('$0', { exact: false })).toBeVisible();
      expect(screen.getByRole('link', { name: 'View example report' }))
        .toHaveAttribute('href', '/examples/practice-report-sample.html');
      const worksheet = screen.getByRole('link', { name: 'Download free planning worksheet' });
      expect(worksheet).toHaveAttribute('href', '/examples/practice-plan-worksheet.md');
      expect(worksheet).toHaveAttribute('download');
      expect(screen.getByText(/No account or purchase is needed/)).toBeVisible();
      expect(screen.queryByRole('region', { name: 'Paid options' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /buy|checkout|subscribe/i })).not.toBeInTheDocument();
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Sign in to your account' })));
      expect(auth).toHaveBeenCalledOnce();
      fireEvent.click(screen.getByRole('link', { name: 'Back to home' }));
      fireEvent.click(screen.getByRole('link', { name: 'Open free Practice' }));
      expect(navigate.mock.calls).toEqual([['search'], ['practice']]);
    } finally {
      unsubscribe();
    }
  });

  it('accepts a separately supplied offer and hides redundant sign-in for members', () => {
    render(<PricingPage onNavigate={vi.fn()} accountAvailable workspaceAvailable
      offer={<section aria-label="Practice reports"><p>Configured offer</p></section>} />);
    expect(screen.getByRole('region', { name: 'Practice reports' })).toHaveTextContent('Configured offer');
    expect(screen.queryByRole('button', { name: 'Sign in to your account' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to workspace' })).toHaveAttribute('href', '/overview');
  });
});
