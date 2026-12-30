import { useCallback, useEffect, useRef, useState } from 'react';
import { billingApi, isHostedCheckoutUrl, isPublicPolicyUrl, type ReportOffer as Offer, type ReportPreview, type ReportStatus } from './billingApi';
import { useAccountStore } from '@/shared/state/accountStore';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { toApiError } from '@/shared/api/apiError';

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

  const available = offer?.available && typeof offer.amountUsdCents === 'number'
    && Number.isInteger(offer.amountUsdCents) && offer.amountUsdCents >= 100 && offer.amountUsdCents <= 99999
    && isPublicPolicyUrl(offer.termsUrl) && isPublicPolicyUrl(offer.refundPolicyUrl);
  // Existing purchases must remain accessible even if the public offer is
  // unavailable, disabled, or slow to load.
  return <AccountReports key={account?.id ?? 'guest'} accountId={account?.id ?? null}
    accountLoading={accountStatus === 'loading'} offer={available ? offer : null} returned={returned}
    offerFailed={offerFailed} retryOffer={() => { setOffer(null); setOfferFailed(false); setAttempt(value => value + 1); }} />;
}

function AccountReports({ accountId, accountLoading, offer, returned, offerFailed, retryOffer }: {
  accountId: string | null; accountLoading: boolean; offer: Offer | null; returned: boolean;
  offerFailed: boolean; retryOffer: () => void;
}) {
  const [status, setStatus] = useState<ReportStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionFailed, setActionFailed] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [purchaseHandle, setPurchaseHandle] = useState('');
  const [otherProfile, setOtherProfile] = useState(false);
  const [preview, setPreview] = useState<{ handle: string; data: ReportPreview } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const previewRequest = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const isCurrent = useCallback(() => useAccountStore.getState().account?.id === accountId, [accountId]);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function check(remaining: number) {
      try {
        let value = await billingApi.status(accountId!, controller.signal);
        if (controller.signal.aborted || !isCurrent()) return;
        if (value.pending && (returned || attempt > 0)) {
          await billingApi.confirm(accountId!, controller.signal);
          if (controller.signal.aborted || !isCurrent()) return;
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
  useEffect(() => () => { operation.current?.abort(); previewRequest.current?.abort(); }, []);

  function clearPreview() {
    previewRequest.current?.abort();
    previewRequest.current = null;
    setPreview(null);
    setPreviewLoading(false);
    setPreviewError(false);
  }

  function selectProfile(value: string) {
    clearPreview();
    setPurchaseHandle(value);
  }

  async function checkPreview() {
    const selected = purchaseHandle.trim();
    if (!accountId || !HANDLE.test(selected) || !isCurrent()) return;
    clearPreview();
    const controller = new AbortController();
    previewRequest.current = controller;
    setPreviewLoading(true);
    try {
      const data = await billingApi.preview(accountId, selected, controller.signal);
      if (!controller.signal.aborted && isCurrent()) setPreview({ handle: selected, data });
    } catch {
      if (!controller.signal.aborted && isCurrent()) setPreviewError(true);
    } finally {
      if (previewRequest.current === controller) {
        previewRequest.current = null;
        setPreviewLoading(false);
      }
    }
  }

  function refresh() {
    clearPreview();
    retryOffer();
    setStatus(null);
    setStatusError(false);
    setNeedsRefresh(false);
    setMessage('');
    setAttempt(value => value + 1);
  }

  async function act(kind: 'checkout' | 'report' | 'calendar') {
    if (!accountId || operation.current || (kind === 'checkout' && needsRefresh) || !isCurrent()) return;
    if (kind === 'checkout' && (!offer || offer.amountUsdCents === null || !preview?.data.eligible
      || preview.handle !== purchaseHandle.trim())) return;
    if (kind !== 'checkout' && !HANDLE.test(handle.trim())) {
      setActionFailed(false);
      setMessage('Enter a valid Codeforces handle.');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setMessage('');
    setActionFailed(false);
    try {
      if (kind === 'checkout') {
        const url = await billingApi.checkout(accountId, {
          amountUsdCents: offer!.amountUsdCents!, testMode: offer!.testMode, handle: preview!.handle,
          termsUrl: offer!.termsUrl!, refundPolicyUrl: offer!.refundPolicyUrl!,
        }, controller.signal);
        if (controller.signal.aborted || !isCurrent()) return;
        if (!isHostedCheckoutUrl(url)) throw new Error('Invalid checkout address');
        window.location.assign(url);
      } else {
        const text = kind === 'calendar'
          ? await billingApi.calendar(accountId, handle.trim(), controller.signal)
          : await billingApi.report(accountId, handle.trim(), controller.signal);
        if (controller.signal.aborted || !isCurrent()) return;
        const url = URL.createObjectURL(new Blob([text], { type: kind === 'calendar' ? 'text/calendar;charset=utf-8' : 'text/markdown;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = kind === 'calendar' ? 'practice-plan-' + handle.trim() + '.ics' : 'practice-report-' + handle.trim() + '.md';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage(kind === 'calendar' ? 'Calendar file downloaded.' : 'Report downloaded.');
      }
    } catch (error) {
      if (!controller.signal.aborted && isCurrent()) {
        setActionFailed(true);
        if (kind === 'checkout') setNeedsRefresh(true);
        const status = toApiError(error).status;
        const detail = status === 412 || status === 401
          ? 'Your sign-in changed. Sign in again before continuing.'
          : status === 429
            ? 'Too many requests. Wait a moment before trying again.'
          : kind === 'checkout' && status === 409
            ? 'The offer or selected profile changed. Refresh access and preview the profile again before checkout.'
          : kind === 'checkout'
            ? 'Checkout could not be confirmed. Refresh access before trying again.'
          : status === 409
            ? 'The synced profile could not be read. Sync it again or refresh report access.'
          : status === 404
            ? 'No synced Practice profile was found for that handle.'
            : 'The request could not be completed. Please try again.';
        setMessage(detail);
      }
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!controller.signal.aborted && isCurrent()) setBusy(false);
    }
  }

  function checkoutControls(label: string) {
    if (!status || !offer) return null;
    if (status.profiles.length === 0 && !status.moreProfiles) return <p>Enable account sync in <a className="underline" href="/practice">Practice</a> and save a profile before checkout.</p>;
    return <div className="space-y-3">
      <p>Select the synced profile you want to preview. The purchase unlocks reports for this account.</p>
      <p>Review the{' '}
        <a className="underline" href={offer.termsUrl} target="_blank" rel="noreferrer">purchase terms (opens in new tab)</a>{' and '}
        <a className="underline" href={offer.refundPolicyUrl} target="_blank" rel="noreferrer">refund policy (opens in new tab)</a>{' before checkout.'}
      </p>
      <label className="block">Profile for report preview
        <select className="block rounded-lg border px-3 py-2" value={otherProfile ? '__other' : purchaseHandle}
          onChange={event => {
            const value = event.target.value;
            setOtherProfile(value === '__other');
            selectProfile(value === '__other' ? '' : value);
          }}>
          <option value="">Choose a synced profile</option>
          {status.profiles.map(profile => <option key={profile} value={profile}>{profile}</option>)}
          {status.moreProfiles && <option value="__other">Enter another synced handle</option>}
        </select>
      </label>
      {otherProfile && <label className="block">Other synced handle
        <input className="block rounded-lg border px-3 py-2" value={purchaseHandle} maxLength={24}
          onChange={event => selectProfile(event.target.value)} />
      </label>}
      <button className={button} disabled={!HANDLE.test(purchaseHandle.trim()) || previewLoading}
        onClick={() => void checkPreview()}>Preview profile</button>
      {previewLoading && <p role="status">Checking report readiness…</p>}
      {previewError && <p role="alert">This profile could not be previewed. Check its sync and try again.</p>}
      {preview && <div role="status">
        {preview.data.eligible ? <p>{preview.handle} has {preview.data.topics} topic(s), {preview.data.dueReviews} due review(s), {preview.data.recentReviews} recent review(s) and {preview.data.unresolvedEntries} unresolved journal entry/entries available for the report.</p>
          : <p>This profile has no report-ready topic evidence. Add a topic goal, a due review, a recent review or an unresolved journal entry in Practice and sync again.</p>}
        {preview.data.eligible && <p>First suggested topics {preview.data.focusTopics.map(topic => topic.replaceAll('-', ' ')).join(', ')}.</p>}
      </div>}
      {preview?.data.eligible && preview.data.firstWeek && <section aria-labelledby="report-week-preview" className="space-y-2">
        <h3 id="report-week-preview" className="font-semibold">Your first week preview</h3>
        <p>{preview.data.firstWeek.topicId.replaceAll('-', ' ')} · {preview.data.firstWeek.stage}</p>
        <p>{preview.data.firstWeek.focus}</p>
        <p><strong>Exercise</strong> {preview.data.firstWeek.exercise}</p>
        <p><strong>Check</strong> {preview.data.firstWeek.check}</p>
        <p>{preview.data.firstWeek.reason}</p>
        <p>Suggested minutes · Study {preview.data.firstWeek.study}, review {preview.data.firstWeek.review}, practice {preview.data.firstWeek.practice}</p>
        <p className="text-sm">The report includes the full four-week plan and calendar. Suggestions can change when your synced records change.</p>
      </section>}
      {preview?.data.eligible && <button className={button} disabled={busy || needsRefresh}
        onClick={() => void act('checkout')}>{label}</button>}
    </div>;
  }

  if (!offer && !offerFailed && !statusError && !status?.entitled && !status?.reviewRequired && !status?.pending && !returned) return null;
  return <section aria-labelledby="practice-reports-title" className="public-plan-offer space-y-4">
    <h2 id="practice-reports-title" className="text-xl font-semibold">Practice reports</h2>
    <p>Download a study report and calendar reminders from your synced Practice records, with review priorities and a four-week plan.</p>
    {offer?.testMode && <p role="status">Payment test mode is enabled. No real payment is collected.</p>}
    {offer && <p>{price(offer.amountUsdCents!)} USD once for this account. No recurring charge.</p>}
    {offerFailed && !status?.entitled && <div>
      <p role="alert">New checkout availability could not be checked.</p>
      <button className={button} onClick={retryOffer}>Retry offer lookup</button>
    </div>}
    {returned && !status?.entitled && <p role="status">Checkout returned. Use the account that completed the purchase to check access.</p>}
    {accountLoading && <p role="status">Checking your account…</p>}
    {!accountLoading && !accountId && (offer || returned) && <button className={button} onClick={openAuthDialog}>Sign in to continue</button>}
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
      <div className="flex flex-wrap gap-3">
        <button className={button} disabled={busy || !handle.trim()} onClick={() => void act('report')}>Download report</button>
        <button className={button} disabled={busy || !handle.trim()} onClick={() => void act('calendar')}>Download calendar</button>
      </div>
      <p className="text-sm">The calendar file contains four all-day weekly reminders starting on today's UTC date. Import it into your calendar and move the reminders as needed.</p>
    </div> : status.reviewRequired ? <div><p role="status">A payment is under review. Avoid making another purchase.</p>
        <a className="underline" href="/support">Get help with your payment</a></div>
      : status.pending ? <div className="space-y-3">
        <p role="status">A checkout is pending. Refresh access to check payment confirmation.</p>
        <p>If you see a charge, avoid paying again and check support.</p>
        <a className="underline" href="/support">Get help with your payment</a>
        {!returned && checkoutControls('Resume existing checkout')}
      </div>
      : returned ? <div className="space-y-3">
        <p role="status">No pending or completed purchase was found for this account. If you see a charge, contact support before purchasing again.</p>
        <a className="underline" href="/support">Get help with your payment</a>
        <a className="underline" href="/pricing">Return to pricing</a>
      </div>
      : offer && checkoutControls('Continue to secure checkout'))}
    {accountId && status && !status.entitled && (offer || status.pending || status.reviewRequired || returned)
      && <button className="underline" disabled={busy} onClick={refresh}>Refresh access</button>}
    {message && <div><p role="status">{message}</p>
      {actionFailed && <a className="underline" href="/support">Get help with your account or payment</a>}</div>}
  </section>;
}
