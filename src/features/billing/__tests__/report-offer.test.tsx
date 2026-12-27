import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccountStore } from '@/shared/state/accountStore';
import type { AccountUser } from '@/shared/types/account';
import { billingApi, isHostedCheckoutUrl, type ReportStatus } from '../billingApi';
import { ReportOffer } from '../ReportOffer';

function account(id: string): AccountUser {
  return { id, email: id + '@example.test', isAdmin: false, createdAt: '', lastLoginAt: null };
}

const free: ReportStatus = { entitled: false, reviewRequired: false, pending: false, profiles: [], moreProfiles: false };

beforeEach(() => {
  window.history.replaceState({}, '', '/pricing');
  useAccountStore.setState({ account: null, status: 'anonymous' });
  vi.spyOn(billingApi, 'offer').mockResolvedValue({ available: true, amountUsdCents: 499, testMode: true });
  vi.spyOn(billingApi, 'status').mockResolvedValue(free);
  vi.spyOn(billingApi, 'confirm').mockResolvedValue({ entitled: false });
  vi.spyOn(billingApi, 'checkout').mockResolvedValue('https://checkout.stripe.com/c/pay/test');
  vi.spyOn(billingApi, 'report').mockResolvedValue('# Report');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('optional Practice report offer', () => {
  it('hides the offer when disabled and there is no account', async () => {
    vi.mocked(billingApi.offer).mockResolvedValue({ available: false, amountUsdCents: null, testMode: false });
    const { container } = render(<ReportOffer />);
    await waitFor(() => expect(billingApi.offer).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(billingApi.checkout).not.toHaveBeenCalled();
  });

  it('discloses the one-time price and requires synced data before checkout', async () => {
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    render(<ReportOffer />);
    expect(await screen.findByText(/4.99 USD once/)).toBeInTheDocument();
    expect(screen.getByText(/test mode/)).toBeInTheDocument();
    expect(await screen.findByText(/Enable account sync/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /secure checkout/ })).not.toBeInTheDocument();
  });

  it('reconciles a delayed payment on return and exposes the synced report', async () => {
    window.history.replaceState({}, '', '/pricing?checkout=return');
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.offer).mockResolvedValue({ available: false, amountUsdCents: null, testMode: false });
    vi.mocked(billingApi.status)
      .mockResolvedValueOnce({ ...free, pending: true, profiles: ['tourist'] })
      .mockResolvedValue({ ...free, entitled: true, profiles: ['tourist'] });
    vi.mocked(billingApi.confirm).mockResolvedValue({ entitled: true });
    render(<ReportOffer />);
    expect(await screen.findByRole('button', { name: 'Download report' })).toBeEnabled();
    expect(billingApi.confirm).toHaveBeenCalledWith('a', expect.any(AbortSignal));
    expect(screen.getByLabelText('Synced Codeforces handle')).toHaveValue('tourist');
  });

  it('does not offer another purchase while a payment is disputed', async () => {
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, reviewRequired: true, profiles: ['tourist'] });
    render(<ReportOffer />);
    expect(await screen.findByText(/payment is under review/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /secure checkout/ })).not.toBeInTheDocument();
  });

  it('ignores a late status response from the previous account', async () => {
    let finish: ((value: ReportStatus) => void) | undefined;
    vi.mocked(billingApi.status).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue({ ...free, profiles: ['second'] });
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    render(<ReportOffer />);
    await waitFor(() => expect(billingApi.status).toHaveBeenCalled());
    act(() => useAccountStore.setState({ account: account('b'), status: 'authenticated' }));
    await screen.findByRole('button', { name: /secure checkout/ });
    await act(async () => finish?.({ ...free, entitled: true, profiles: ['first'] }));
    expect(screen.queryByRole('button', { name: 'Download report' })).not.toBeInTheDocument();
    expect(billingApi.checkout).not.toHaveBeenCalled();
  });

  it('rejects non-Stripe redirect addresses', async () => {
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, profiles: ['tourist'] });
    vi.mocked(billingApi.checkout).mockResolvedValue('https://checkout.stripe.com.evil.test/');
    render(<ReportOffer />);
    fireEvent.click(await screen.findByRole('button', { name: /secure checkout/ }));
    expect(await screen.findByText(/could not be completed/)).toBeInTheDocument();
    expect(isHostedCheckoutUrl('https://user@checkout.stripe.com/')).toBe(false);
    expect(isHostedCheckoutUrl('javascript:alert(1)')).toBe(false);
    expect(isHostedCheckoutUrl('https://checkout.stripe.com/c/pay/test')).toBe(true);
  });
});
