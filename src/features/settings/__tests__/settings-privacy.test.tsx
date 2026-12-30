import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Settings } from '@/features/settings/Settings';

vi.mock('@/features/appearance/components/AppearanceStudio', () => ({ AppearanceStudio: () => null }));
vi.mock('@/features/notifications/components/NotificationSettings', () => ({ NotificationSettings: () => null }));

describe('Settings data controls', () => {
  it('explains visibility and exposes only working local controls for a guest', () => {
    const clear = vi.fn();
    render(<Settings user={null} onLogout={vi.fn()} onClearCache={clear} />);
    fireEvent.click(screen.getByRole('button', { name: 'Privacy' }));
    expect(screen.queryByRole('button', { name: 'Public' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Codeforces social settings' })).toHaveAttribute('href', 'https://codeforces.com/settings/social');
    expect(screen.getByRole('link', { name: 'Read about data and privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('button', { name: 'Export viewed profile' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Where your data lives' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Manage training sync' })).toHaveAttribute('href', '/practice#training-sync-heading');
    expect(screen.getByRole('link', { name: 'training backup' })).toHaveAttribute('href', '/practice#training-backup-title');
    expect(screen.getByRole('link', { name: 'competition plan backup' })).toHaveAttribute('href', '/practice#opportunity-backup-title');
    fireEvent.click(screen.getByRole('button', { name: 'Clear Cache' }));
    expect(clear).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Data' }));
    expect(screen.getByText('Use Practice sync controls to manage your synced training copy.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear cache' }));
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it('opens and restores settings sections from browser history', () => {
    window.history.replaceState({}, '', '/settings#data');
    const view = render(<Settings user={null} onLogout={vi.fn()} onClearCache={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Data' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Privacy' }));
    expect(window.location.hash).toBe('#privacy');
    window.history.replaceState({}, '', '/settings#appearance');
    fireEvent(window, new PopStateEvent('popstate'));
    expect(screen.getByRole('button', { name: 'Appearance' })).toHaveAttribute('aria-pressed', 'true');
    window.history.replaceState({}, '', '/settings#notification-verify=test-token');
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByRole('button', { name: 'Notifications' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Data' }));
    expect(window.location.hash).toBe('#data');
    view.unmount();
    window.history.replaceState({}, '', '/');
  });
});
