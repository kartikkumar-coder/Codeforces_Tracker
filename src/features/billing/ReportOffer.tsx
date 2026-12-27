import { useCallback, useEffect, useRef, useState } from 'react';
import { billingApi, isHostedCheckoutUrl, type ReportOffer as Offer, type ReportStatus } from './billingApi';
import { useAccountStore } from '@/shared/state/accountStore';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { isApiError } from '@/shared/api/apiError';

const HANDLE = /^[A-Za-z0-9_.-]{1,24}$/;
const price = (cents: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD',
}).format(cents / 100);
const button = 'workspace-button rounded-xl px-4 py-2 font-medium disabled:opacity-50';

/** Optional offer. No checkout is shown until the server publishes a valid offer. */
export function ReportOffer() {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [offerFailed, setOfferFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const account = useAccountStore(state => state.account);
  const accountStatus = useAccountStore(state => state.status);
  const returned = new URLSearchParams(window.location.search).get('checkout') === 'return';
  useEffect(() => {
    const controller = new AbortController();
    billingApi.offer(controller.signal).then(value => {
      if (!controller.signal.aborted) setOffer(value);
    }).catch(() => {
      if (!controller.signal.aborted) setOfferFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  if (offerFailed && returned) {
    return <section className="public-plan-offer" aria-label="Practice reports"><p role="alert">Report availability could not be checked.</p>
      <button className={button} onClick={() => { setOfferFailed(false); setAttempt(value => value + 1); }}>Retry</button></section>;
  }
  if (!offer) return null;
  const available = offer.available && typeof offer.amountUsdCents === 'number'
    && Number.isInteger(offer.amountUsdCents) && offer.amountUsdCents >= 100;
  if (!account && !available) return null;
  return <AccountReports key={account?.id ?? 'guest'} accountId={account?.id ?? null}
    accountLoading={accountStatus === 'loading'} offer={available ? offer : null} returned={returned} />;
}

function AccountReports({ accountId, accountLoading, offer, returned }: {
  accountId: string | null; accountLoading: boolean; offer: Offer | null; returned: boolean;
}) {
  const [status, setStatus] = useState<ReportStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef<AbortController | null>(null);
  const isCurrent = useCallback(() => useAccountStore.getState().account?.id === accountId, [accountId]);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function check(remaining: number) {
      try {
        let value = await billingApi.status(accountId!, controller.signal);
        if (value.pending && (returned || attempt > 0)) {
          await billingApi.confirm(accountId!, controller.signal);
          value = await billingApi.status(accountId!, controller.signal);
        }
        if (controller.signal.aborted || !isCurrent()) return;
        setStatus(value);
        setHandle(previous => previous || value.profiles[0] || '');
        if (returned && value.pending && !value.entitled && remaining > 0) {
          const delay = [1000, 2000, 4000, 8000][4 - remaining] ?? 8000;
          timer = window.setTimeout(() => void check(remaining - 1), delay);
        }
      } catch {
        if (!controller.signal.aborted && isCurrent()) setStatusError(true);
      }
    }
    void check(4);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [accountId, attempt, isCurrent, returned]);
  useEffect(() => () => operation.current?.abort(), []);

  function refresh() {
    setStatus(null);
    setStatusError(false);
    setAttempt(value => value + 1);
  }

  async function act(kind: 'checkout' | 'report') {
    if (!accountId || busy || !isCurrent()) return;
    if (kind === 'report' && !HANDLE.test(handle.trim())) {
      setMessage('Enter a valid Codeforces handle.');
      return;
    }
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setMessage('');
    try {
      if (kind === 'checkout') {
        const url = await billingApi.checkout(accountId, controller.signal);
        if (controller.signal.aborted || !isCurrent()) return;
        if (!isHostedCheckoutUrl(url)) throw new Error('Invalid checkout address');
        window.location.assign(url);
      } else {
        const text = await billingApi.report(accountId, handle.trim(), controller.signal);
        if (controller.signal.aborted || !isCurrent()) return;
        const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'practice-report-' + handle.trim() + '.md';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage('Report downloaded.');
      }
    } catch (error) {
      if (!controller.signal.aborted && isCurrent()) {
        const detail = isApiError(error) && error.status === 409
          ? 'Sync a Practice profile first, or refresh your report access.'
          : isApiError(error) && error.status === 404
            ? 'No synced Practice profile was found for that handle.'
            : 'The request could not be completed. Please try again.';
        setMessage(detail);
      }
    } finally {
      if (!controller.signal.aborted && isCurrent()) setBusy(false);
    }
  }

  if (!offer && !status?.entitled && !status?.reviewRequired && !status?.pending && !returned) return null;
  return <section aria-labelledby="practice-reports-title" className="public-plan-offer space-y-4">
    <h2 id="practice-reports-title" className="text-xl font-semibold">Practice reports</h2>
    <p>Download a study report from your synced Practice records, with review priorities and a four-week plan.</p>
    {offer?.testMode && <p role="status">Payment test mode is enabled. No real payment is collected.</p>}
    {offer && <p>{price(offer.amountUsdCents!)} USD once for this account. No recurring charge.</p>}
    {returned && !status?.entitled && <p role="status">Checkout returned. Access appears after payment confirmation.</p>}
    {accountLoading && <p role="status">Checking your account…</p>}
    {!accountLoading && !accountId && <button className={button} onClick={openAuthDialog}>Sign in to continue</button>}
    {accountId && !status && !statusError && <p role="status">Checking report access…</p>}
    {accountId && statusError && <div><p role="alert">Report access could not be checked.</p>
      <button className={button} onClick={refresh}>Retry</button></div>}
    {accountId && status && (status.entitled ? <div className="space-y-3">
      <label className="block">Synced Codeforces handle
        <input className="block rounded-lg border px-3 py-2" list="report-profiles" value={handle}
          onChange={event => setHandle(event.target.value)} maxLength={24} />
      </label>
      <datalist id="report-profiles">{status.profiles.map(profile => <option key={profile} value={profile} />)}</datalist>
      {status.moreProfiles && <p>Enter a handle directly to access profiles beyond the first 100.</p>}
      <button className={button} disabled={busy || !handle.trim()} onClick={() => void act('report')}>Download report</button>
    </div> : status.reviewRequired ? <p role="status">A payment is under review. Contact the site operator before making another purchase.</p>
      : returned && status.pending ? <p role="status">Payment confirmation is pending. Refresh access in a moment.</p>
      : offer && <div className="space-y-3">
      {status.profiles.length === 0
        ? <p>Enable account sync in <a className="underline" href="/practice">Practice</a> and save a profile before checkout.</p>
        : <button className={button} disabled={busy} onClick={() => void act('checkout')}>Continue to secure checkout</button>}
    </div>)}
    {accountId && status && !status.entitled && (offer || status.pending || status.reviewRequired || returned)
      && <button className="underline" onClick={refresh}>Refresh access</button>}
    {message && <p role="status">{message}</p>}
  </section>;
}
