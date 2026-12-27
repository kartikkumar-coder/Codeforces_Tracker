import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/testing/setup';
import { cleanup, waitFor } from '@testing-library/react';
import { AccountDeletionControl } from '@/features/account/components/AccountDeletionControl';
import { useAccountStore } from '@/shared/state/accountStore';
import type { AccountUser } from '@/shared/types/account';

const account: AccountUser = { id: 'account-a', email: 'a@example.com', isAdmin: false, createdAt: '', lastLoginAt: null };
const fetchMock = vi.fn();
vi.mock('@/shared/hooks/useMotionPolicy', () => ({ useMotionPolicy: () => ({ level: 'off' }) }));

beforeEach(() => {
  act(() => useAccountStore.setState({ account, status: 'authenticated' }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  useAccountStore.setState({ account: null, status: 'anonymous' });
});

function fill() {
  fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'current password' } });
  fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
}

describe('account deletion', () => {
  it('requires explicit confirmation and sends only the displayed account credentials', async () => {
    fetchMock.mockResolvedValue({ status: 204 });
    render(<AccountDeletionControl />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByRole('button', { name: 'Permanently delete account' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete account' }));
    await screen.findByRole('status');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/delete-account', expect.objectContaining({
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Account-Id': 'account-a' },
      body: JSON.stringify({ password: 'current password', confirmation: 'DELETE' }),
    }));
    expect(useAccountStore.getState().account).toBeNull();
  });

  it('keeps the account on rejection and clears the password for a retry', async () => {
    fetchMock.mockResolvedValue({ status: 403 });
    render(<AccountDeletionControl />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('password is incorrect');
    expect(screen.getByLabelText('Current password')).toHaveValue('');
    expect(useAccountStore.getState().account).toEqual(account);
  });

  it('does not clear a newer sign-in after a delayed deletion response', async () => {
    let finish: (value: { status: number }) => void = () => {};
    fetchMock.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<AccountDeletionControl />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete account' }));
    await act(async () => {
      useAccountStore.setState({ account: { ...account, id: 'account-b' } });
      finish({ status: 204 });
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(useAccountStore.getState().account?.id).toBe('account-b');
  });

  it('links to payment and support guidance when deletion is blocked', async () => {
    fetchMock.mockResolvedValue({ status: 409 });
    render(<AccountDeletionControl />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('checkout is pending');
    expect(screen.getByRole('link', { name: 'Check Pricing' })).toHaveAttribute('href', '/pricing');
    expect(screen.getByRole('link', { name: /Help with account or payment/ })).toHaveAttribute('href', '/support');
    expect(useAccountStore.getState().account).toEqual(account);
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });

  it('does not report an earlier deletion after another account signs out', async () => {
    fetchMock.mockResolvedValue({ status: 204 });
    render(<AccountDeletionControl />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete account' }));
    await screen.findByRole('status');
    act(() => useAccountStore.setState({ account: { ...account, id: 'account-b' }, status: 'authenticated' }));
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeVisible();
    act(() => useAccountStore.setState({ account: null, status: 'anonymous' }));
    expect(screen.queryByText(/account was deleted/)).not.toBeInTheDocument();
  });
});
