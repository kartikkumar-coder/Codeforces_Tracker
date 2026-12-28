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
  vi.spyOn(billingApi, 'calendar').mockResolvedValue('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('optional Practice report offer', () => {
  it('downloads the entitled account calendar without requesting a new purchase', async () => {
    const OriginalURL = URL;
    const create = vi.fn(() => 'blob:fixture');
    vi.stubGlobal('URL', class extends OriginalURL {
      static createObjectURL = create;
      static revokeObjectURL = vi.fn();
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, entitled: true, profiles: ['tourist'] });
    render(<ReportOffer />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download calendar' }));
    expect(await screen.findByText('Calendar file downloaded.')).toBeVisible();
    expect(billingApi.calendar).toHaveBeenCalledWith('a', 'tourist', expect.any(AbortSignal));
    expect(billingApi.checkout).not.toHaveBeenCalled();
    expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe('practice-plan-tourist.ics');
    expect(create).toHaveBeenCalledOnce();
  });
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
    expect(await screen.findByText(/Checkout could not be confirmed/)).toBeInTheDocument();
    expect(isHostedCheckoutUrl('https://user@checkout.stripe.com/')).toBe(false);
    expect(isHostedCheckoutUrl('javascript:alert(1)')).toBe(false);
    expect(isHostedCheckoutUrl('https://checkout.stripe.com/c/pay/test')).toBe(true);
  });

  it('keeps purchased reports available when the offer endpoint fails', async () => {
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.offer).mockRejectedValue(new Error('offline'));
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, entitled: true, profiles: ['tourist'] });
    render(<ReportOffer />);
    expect(await screen.findByRole('button', { name: 'Download report' })).toBeEnabled();
    expect(screen.queryByText(/availability could not be checked/)).not.toBeInTheDocument();
    expect(billingApi.checkout).not.toHaveBeenCalled();
  });

  it('offers a safe resume for a canceled checkout and a support path for pending payment', async () => {
    window.history.replaceState({}, '', '/pricing?checkout=cancel');
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, pending: true, profiles: ['tourist'] });
    render(<ReportOffer />);
    expect(await screen.findByRole('button', { name: 'Resume existing checkout' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Continue to secure checkout/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get help with your payment' })).toHaveAttribute('href', '/support');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh access' }));
    await waitFor(() => expect(billingApi.confirm).toHaveBeenCalledOnce());
  });

  it('retries a failed confirmation without offering a second checkout', async () => {
    window.history.replaceState({}, '', '/pricing?checkout=return');
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValueOnce({ ...free, pending: true, profiles: ['tourist'] })
      .mockResolvedValueOnce({ ...free, pending: true, profiles: ['tourist'] })
      .mockResolvedValue({ ...free, entitled: true, profiles: ['tourist'] });
    vi.mocked(billingApi.confirm).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ entitled: true });
    render(<ReportOffer />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Download report' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /checkout/i })).not.toBeInTheDocument();
    expect(billingApi.checkout).not.toHaveBeenCalled();
  });

  it('requires a status refresh after an uncertain checkout and handles raw HTTP errors', async () => {
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, profiles: ['tourist'] });
    vi.mocked(billingApi.checkout).mockRejectedValue(Object.assign(new Error('conflict'), {
      isAxiosError: true, response: { status: 409, data: {} },
    }));
    render(<ReportOffer />);
    fireEvent.click(await screen.findByRole('button', { name: /Continue to secure checkout/ }));
    expect(await screen.findByText(/Checkout could not continue/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Continue to secure checkout/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh access' }));
    expect(await screen.findByRole('button', { name: /Continue to secure checkout/ })).toBeEnabled();
    expect(billingApi.checkout).toHaveBeenCalledTimes(1);
  });

  it('does not confirm an old account after a delayed pending status', async () => {
    window.history.replaceState({}, '', '/pricing?checkout=return');
    let finish: ((value: ReportStatus) => void) | undefined;
    vi.mocked(billingApi.status).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue({ ...free, entitled: true, profiles: ['second'] });
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    render(<ReportOffer />);
    await waitFor(() => expect(billingApi.status).toHaveBeenCalled());
    act(() => useAccountStore.setState({ account: account('b'), status: 'authenticated' }));
    await screen.findByRole('button', { name: 'Download report' });
    await act(async () => finish?.({ ...free, pending: true }));
    expect(billingApi.confirm).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Synced Codeforces handle')).toHaveValue('second');
  });

  it('explains a missing synced report using the HTTP status', async () => {
    useAccountStore.setState({ account: account('a'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, entitled: true, profiles: ['tourist'] });
    vi.mocked(billingApi.report).mockRejectedValue(Object.assign(new Error('missing'), {
      isAxiosError: true, response: { status: 404, data: {} },
    }));
    render(<ReportOffer />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download report' }));
    expect(await screen.findByText(/No synced Practice profile/)).toBeVisible();
    expect(screen.getByRole('link', { name: /Get help with your account or payment/ })).toHaveAttribute('href', '/support');
  });

  it('does not invite a second purchase on a return with no matching payment', async () => {
    window.history.replaceState({}, '', '/pricing?checkout=return');
    useAccountStore.setState({ account: account('other'), status: 'authenticated' });
    vi.mocked(billingApi.status).mockResolvedValue({ ...free, profiles: ['tourist'] });
    render(<ReportOffer />);
    expect(await screen.findByText(/No pending or completed purchase/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /secure checkout/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return to pricing' })).toHaveAttribute('href', '/pricing');
    expect(screen.getByRole('link', { name: 'Get help with your payment' })).toHaveAttribute('href', '/support');
  });
});
