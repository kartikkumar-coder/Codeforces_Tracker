import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ResetPassword } from '@/features/account/ResetPassword';

const resetPassword = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/api', () => ({ cfApi: { resetPassword } }));
const token = 'a'.repeat(43);

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  resetPassword.mockReset();
});

describe('password reset link', () => {
  it('removes the token from the address bar and submits only matching passwords', async () => {
    window.history.replaceState(null, '', '/reset-password#token=' + token);
    resetPassword.mockResolvedValue(undefined);
    render(<ResetPassword />);
    expect(window.location.hash).toBe('');
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: 'new password' } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: 'different password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.');
    expect(resetPassword).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: 'new password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/Password updated/);
    expect(resetPassword).toHaveBeenCalledWith(token, 'new password');
  });

  it('rejects malformed or missing links and allows retry after an API failure', async () => {
    window.history.replaceState(null, '', '/reset-password#token=bad');
    const invalid = render(<ResetPassword />);
    expect(screen.getByRole('alert')).toHaveTextContent(/missing or invalid/);
    invalid.unmount();
    window.history.replaceState(null, '', '/reset-password#token=' + token);
    resetPassword.mockRejectedValue(new Error('Link expired'));
    render(<ResetPassword />);
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: 'new password' } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: 'new password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Update password' })).toBeEnabled();
  });

  it('replaces a link opened in the same page and clears the previous form', () => {
    window.history.replaceState(null, '', '/reset-password#token=' + token);
    render(<ResetPassword />);
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: 'old entry' } });
    window.history.replaceState(null, '', '/reset-password#token=' + 'b'.repeat(43));
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(window.location.hash).toBe('');
    expect(screen.getByLabelText(/^New password/)).toHaveValue('');
  });
});
