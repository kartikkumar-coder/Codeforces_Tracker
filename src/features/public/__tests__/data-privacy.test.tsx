import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataPrivacyPage } from '@/features/public/DataPrivacyPage';

describe('DataPrivacyPage', () => {
  it('explains local, synced and external data to guests and opens sign-in explicitly', () => {
    const navigate = vi.fn();
    const auth = vi.fn();
    window.addEventListener('cf-tracker:open-auth', auth);
    try {
      render(<DataPrivacyPage onNavigate={navigate} signedIn={false} />);
      expect(screen.getByRole('heading', { name: 'Data and privacy' })).toHaveFocus();
      for (const name of ['Browser storage', 'Accounts and sync', 'Codeforces and external services', 'Feedback and payments', 'Manage your data']) {
        expect(screen.getByRole('heading', { name })).toBeVisible();
      }
      expect(screen.getByText(/study records become eligible for cleanup after 35 days/i)).toBeVisible();
      expect(screen.getByText(/hashed sign-in and recovery security counters/i)).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Sign in to your account' }));
      expect(auth).toHaveBeenCalledOnce();
      fireEvent.click(screen.getByRole('link', { name: 'Open Practice' }));
      expect(navigate).toHaveBeenCalledWith('practice');
    } finally {
      window.removeEventListener('cf-tracker:open-auth', auth);
    }
  });

  it('links signed-in users to settings without triggering authentication', () => {
    const navigate = vi.fn();
    render(<DataPrivacyPage onNavigate={navigate} signedIn />);
    expect(screen.queryByRole('button', { name: 'Sign in to your account' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Open settings' }));
    expect(navigate).toHaveBeenCalledWith('settings');
  });
});
