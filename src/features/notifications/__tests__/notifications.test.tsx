import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationSettings } from '@/features/notifications/components/NotificationSettings';
import { NotificationCenter } from '@/features/notifications/components/NotificationCenter';
import type { NotificationSettings as SettingsData } from '@/shared/types/notificationTypes';
import { useAccountStore } from '@/shared/state/accountStore';

const api = vi.hoisted(() => ({
  getNotificationSettings: vi.fn(), saveNotificationSettings: vi.fn(), getNotificationInbox: vi.fn(),
  readNotifications: vi.fn(), testNotification: vi.fn(), requestNotificationEmail: vi.fn(),
  verifyNotificationEmail: vi.fn(), retryNotificationEmail: vi.fn(),
}));
vi.mock('@/shared/api/api', () => ({ cfApi: api }));

const account = (id: string) => ({ id, email: id + '@example.test', isAdmin: false, createdAt: '', lastLoginAt: null });

const settings: SettingsData = {
  preferences: {
    handle: '', contest_reminder: true, rating_change: true, streak_reminder: true,
    weekly_summary: false, weekly_email: false, new_features: false, reminder_hour: 18,
    practice_reminder: false, time_zone: 'UTC', practice_hour: 18, quiet_start: 22, quiet_end: 8,
  },
  email_available: false, email_verified: false, email_failures: 0,
};

function mount(element: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

beforeEach(() => {
  vi.resetAllMocks();
  useAccountStore.setState({ account: account('account-a'), status: 'authenticated' });
  api.getNotificationSettings.mockResolvedValue(settings);
  api.saveNotificationSettings.mockImplementation(async (_account, preferences) => ({ ...settings, preferences }));
  api.getNotificationInbox.mockResolvedValue({
    unread: 1, items: [{ id: 'event-1', kind: 'rating_change', title: 'Rating updated',
      body: 'Your rating is now 1500.', href: '/contests', created_at: 1790000000, read_at: null }],
  });
  api.readNotifications.mockResolvedValue(undefined);
  api.testNotification.mockResolvedValue(undefined);
});
afterEach(cleanup);

it('previews the weekly summary without enabling or sending notifications', async () => {
  mount(<NotificationSettings suggestedHandle="tourist" />);
  const preview = await screen.findByText('Preview weekly summary');
  fireEvent.click(preview);
  expect(screen.getByText(/Example only/)).toBeVisible();
  expect(screen.getByText(/8 submissions and 3 distinct accepted problems/)).toBeVisible();
  expect(screen.getByRole('link', { name: /Open Practice/ })).toHaveAttribute('href', '/practice');
  expect(screen.getByRole('switch', { name: /Weekly summary/ })).not.toBeChecked();
  expect(api.saveNotificationSettings).not.toHaveBeenCalled();
  expect(api.testNotification).not.toHaveBeenCalled();
});

describe('notification settings and inbox', () => {
  it('saves the selected handle, alert choices and time', async () => {
    mount(<NotificationSettings suggestedHandle="tourist" />);
    const weekly = await screen.findByRole('switch', { name: /Weekly summary/ });
    fireEvent.click(weekly);
    fireEvent.change(screen.getByLabelText('Reminder and summary time'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    await screen.findByText('Notification preferences saved.');
    expect(api.saveNotificationSettings).toHaveBeenCalledWith('account-a', expect.objectContaining({
      handle: 'tourist', weekly_summary: true, reminder_hour: 20,
    }));
    expect(screen.getByText(/Email delivery is unavailable/)).toBeVisible();
  });

  it('creates a test notification and exposes its inbox action', async () => {
    mount(<NotificationSettings suggestedHandle="tourist" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send test notification' }));
    await screen.findByText('Test notification added to your inbox.');
    expect(api.testNotification).toHaveBeenCalledWith('account-a');
  });

  it('saves explicit practice reminder consent and local quiet hours', async () => {
    mount(<NotificationSettings suggestedHandle="tourist" />);
    fireEvent.click(await screen.findByRole('switch', { name: /Weekly practice reminder/ }));
    fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: 'America/New_York' } });
    fireEvent.change(screen.getByLabelText('Quiet hours start'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Monday reminder time'), { target: { value: '19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    await screen.findByText('Notification preferences saved.');
    expect(api.saveNotificationSettings).toHaveBeenCalledWith('account-a', expect.objectContaining({
      practice_reminder: true, time_zone: 'America/New_York', practice_hour: 19, quiet_start: 21, quiet_end: 8,
    }));
  });

  it('opens the inbox and marks notifications read', async () => {
    mount(<NotificationCenter />);
    const trigger = await screen.findByRole('button', { name: /Notifications, 1 unread/ });
    fireEvent.click(trigger);
    expect(await screen.findByRole('dialog', { name: 'Notification inbox' })).toBeVisible();
    expect(screen.getByText('Rating updated')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => expect(api.readNotifications).toHaveBeenCalledWith('account-a', undefined));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('loads older notifications without losing the first page', async () => {
    const item = { id: 'first', kind: 'test', title: 'Recent alert', body: 'Recent',
      href: '/settings', created_at: 1790000000, read_at: null };
    api.getNotificationInbox.mockImplementation(async (_account: string, offset: number) => offset === 0
      ? { items: [item], unread: 2, next_offset: 100 }
      : { items: [{ ...item, id: 'second', title: 'Older alert' }], unread: 2, next_offset: null });
    mount(<NotificationCenter />);
    fireEvent.click(await screen.findByRole('button', { name: /Notifications, 2 unread/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Load older notifications' }));
    expect(await screen.findByText('Older alert')).toBeVisible();
    expect(screen.getByText('Recent alert')).toBeVisible();
    expect(api.getNotificationInbox).toHaveBeenCalledWith('account-a', 100);
  });

  it('keeps a delayed save bound to its original account after switching', async () => {
    let finish: (value: SettingsData) => void = () => {};
    api.saveNotificationSettings.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    api.getNotificationSettings.mockImplementation(async (id: string) => ({
      ...settings, preferences: { ...settings.preferences, handle: id === 'account-a' ? 'first' : 'second' },
    }));
    mount(<NotificationSettings suggestedHandle="" />);
    await waitFor(() => expect(screen.getByLabelText('Codeforces handle')).toHaveValue('first'));
    fireEvent.click(screen.getByRole('switch', { name: /Weekly summary/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    await waitFor(() => expect(api.saveNotificationSettings).toHaveBeenCalledWith('account-a', expect.anything()));
    act(() => useAccountStore.setState({ account: account('account-b'), status: 'authenticated' }));
    await waitFor(() => expect(screen.getByLabelText('Codeforces handle')).toHaveValue('second'));
    await act(async () => finish(settings));
    expect(screen.getByLabelText('Codeforces handle')).toHaveValue('second');
    expect(screen.queryByText('Notification preferences saved.')).not.toBeInTheDocument();
    expect(api.getNotificationSettings).toHaveBeenCalledWith('account-b');
  });
});
