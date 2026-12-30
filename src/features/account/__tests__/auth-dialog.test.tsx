import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthDialog } from '@/features/account/components/AuthDialog';
import { DeferredAuthDialog } from '@/features/account/components/DeferredAuthDialog';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { createAxiosMock } from '@/testing/mocks/axiosMock';
import { resetAccountStoreForTests, useAccountStore } from '@/shared/state/accountStore';

const axiosMocks = vi.hoisted(() => ({ current: null as ReturnType<typeof createAxiosMock> | null }));

vi.mock('axios', async () => {
  const { createAxiosMock: create } = await import('@/testing/mocks/axiosMock');
  const mock = create();
  axiosMocks.current = mock;
  return { default: mock.axios };
});

const ACCOUNT_USER = {
  id: 'u-1',
  email: 'tracked@example.com',
  is_admin: false,
  created_at: '2026-01-01T00:00:00Z',
  last_login_at: null,
};

function mock() {
  const current = axiosMocks.current;
  if (!current) throw new Error('The axios mock was not installed');
  return current;
}

function openDialog() {
  render(<AuthDialog />);
  act(() => {
    openAuthDialog();
  });
}

beforeEach(() => {
  resetAccountStoreForTests();
  mock().state.reset();
  mock().state.handle = () => ({ status: 200, data: { user: ACCOUNT_USER } });
  vi.mocked(localStorage.getItem).mockReturnValue(null);
});

describe('the sign-in and sign-up view', () => {
  it('opens the deferred dialog, preserves recovery access and restores the opener', async () => {
    render(<><button type="button" onClick={openAuthDialog}>Open account</button><DeferredAuthDialog /></>);
    const opener = screen.getByRole('button', { name: 'Open account' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Sign in' });
    expect(screen.getByLabelText(/Email/)).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(dialog).toHaveAccessibleName('Reset your password');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    expect(await screen.findByRole('dialog', { name: 'Sign in' })).toBeVisible();
  });

  it('opens the deferred sign-in return link and removes its flag', async () => {
    window.history.replaceState(null, '', '/?signin=1');
    try {
      render(<DeferredAuthDialog />);
      expect(await screen.findByRole('dialog', { name: 'Sign in' })).toBeVisible();
      await waitFor(() => expect(window.location.search).toBe(''));
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('contains keyboard focus, supports arrow-key tabs, and restores the opener on Escape', () => {
    render(<><button type="button" onClick={openAuthDialog}>Open account</button><AuthDialog /></>);
    const opener = screen.getByRole('button', { name: 'Open account' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByLabelText(/Email/)).toHaveFocus();
    const close = screen.getByRole('button', { name: 'Close account dialog' });
    const forgot = screen.getByRole('button', { name: 'Forgot password?' });
    forgot.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(forgot).toHaveFocus();
    const signIn = screen.getByRole('tab', { name: 'Sign in' });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'typed password' } });
    signIn.focus();
    fireEvent.keyDown(signIn, { key: 'Home' });
    fireEvent.click(signIn);
    expect(screen.getByLabelText(/Password/)).toHaveValue('typed password');
    fireEvent.keyDown(signIn, { key: 'ArrowRight' });
    const signUp = screen.getByRole('tab', { name: 'Sign up' });
    expect(signUp).toHaveFocus();
    expect(signUp).toHaveAttribute('aria-selected', 'true');
    expect(signIn).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel', { name: 'Sign up' })).toBeVisible();
    fireEvent.keyDown(signUp, { key: 'Home' });
    expect(signIn).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('moves focus to the email field when entering and leaving recovery', () => {
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByLabelText(/Email/)).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
    expect(screen.getByLabelText(/Email/)).toHaveFocus();
  });

  it('opens sign-in from the recovery return link and removes the flag', async () => {
    window.history.replaceState(null, '', '/?signin=1');
    render(<AuthDialog />);
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(window.location.search).toBe('');
  });

  it('requests a recovery link without exposing account existence', async () => {
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.queryByLabelText(/^Password/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'missing@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/If an account exists/);
    expect(mock().state.requests.find(request => request.url === '/auth/forgot-password')?.body)
      .toEqual({ email: 'missing@example.com' });
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
  });

  it('explains unavailable reset email delivery and lets the user retry', async () => {
    let attempts = 0;
    mock().state.handle = (request) => {
      if (request.url === '/auth/forgot-password' && ++attempts === 1) {
        return { status: 503, data: { detail: 'Password recovery email is temporarily unavailable.' } };
      }
      return { status: 200, data: { success: true } };
    };
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'learner@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Password reset emails are currently unavailable/);
    expect(screen.queryByText(/Backend is unreachable/)).toBeNull();
    expect(screen.getByLabelText(/Email/)).toHaveValue('learner@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/If an account exists/);
    expect(attempts).toBe(2);
  });

  it('keeps a genuine backend outage distinct from unavailable reset email delivery', async () => {
    mock().state.handle = () => ({ status: 503, data: { detail: 'Service unavailable' } });
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'learner@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Backend is unreachable/);
  });

  it('signs in with the email and password and stores the returned account', async () => {
    openDialog();

    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'tracked@example.com' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'correct horse' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    });

    await waitFor(() => {
      expect(useAccountStore.getState().account?.email).toBe('tracked@example.com');
    });
    expect(useAccountStore.getState().status).toBe('authenticated');

    const login = mock().state.requests.find((request) => request.url === '/auth/login');
    expect(login?.method).toBe('post');
    expect(login?.body).toEqual({ email: 'tracked@example.com', password: 'correct horse' });
  });

  it('explains the sign-in wait and keeps password recovery available', async () => {
    mock().state.handle = () => ({
      status: 429, data: { detail: 'Too many sign-in attempts.' }, headers: { 'retry-after': '420' },
    });
    openDialog();
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'tracked@example.com' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'wrong password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try again in 7 minutes/);
    expect(screen.getByLabelText(/Email/)).toHaveValue('tracked@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  });

  it('signs up with the email and password', async () => {
    openDialog();

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Sign up' }));
    });

    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'correct horse' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    });

    await waitFor(() => {
      expect(useAccountStore.getState().status).toBe('authenticated');
    });

    const registration = mock().state.requests.find((request) => request.url === '/auth/register');
    expect(registration?.method).toBe('post');
    expect(registration?.body).toEqual({ email: 'new@example.com', password: 'correct horse' });
  });

  it('shows the conflict error and keeps the email when the email is already registered', async () => {
    mock().state.handle = (request) => {
      if (request.url === '/auth/register') {
        return { status: 409, data: { detail: 'Email already registered.' } };
      }
      return { status: 200, data: { user: ACCOUNT_USER } };
    };

    openDialog();

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Sign up' }));
    });

    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'taken@example.com' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'correct horse' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('An account with that email already exists.');
    expect(screen.getByLabelText(/Email/)).toHaveValue('taken@example.com');
    expect(useAccountStore.getState().status).not.toBe('authenticated');
  });
});
