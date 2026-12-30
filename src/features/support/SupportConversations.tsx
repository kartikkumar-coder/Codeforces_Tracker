import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAccountStore } from '@/shared/state/accountStore';
import { getSessionSnapshot, isCurrentSession } from '@/shared/api/unauthorized';
import { Button } from '@/shared/components/ui/Button';
import { isSupportConflict, SUPPORT_CATEGORIES, supportApi, supportRejection, supportRequestId, type SupportCategory, type SupportDetail, type SupportSummary } from './supportApi';
import { WorkflowStatusPanel } from './WorkflowStatusPanel';

const categories: Record<SupportCategory, string> = { account: 'Account', practice: 'Practice', payment: 'Payment', other: 'Other' };
const field = 'w-full rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] px-3 py-2 text-[rgb(var(--foreground))]';
const date = (seconds: number) => new Date(seconds * 1000).toLocaleString();

/** Remount on account or role changes so drafts and responses never cross accounts. */
export function SupportConversations() {
  const account = useAccountStore(state => state.account);
  if (!account) return null;
  return <AccountSupport key={account.id + ':' + account.isAdmin + ':' + getSessionSnapshot().generation} accountId={account.id} isAdmin={account.isAdmin} />;
}

type Pending =
  | { kind: 'create'; requestId: string; category: SupportCategory; subject: string; message: string }
  | { kind: 'reply'; requestId: string; id: string; revision: number; message: string }
  | { kind: 'close'; id: string; revision: number };

function AccountSupport({ accountId, isAdmin }: { accountId: string; isAdmin: boolean }) {
  const [admin, setAdmin] = useState(false);
  const [viewLocked, setViewLocked] = useState(false);
  return <section aria-labelledby="support-conversations-title" className="space-y-4">
    <h2 id="support-conversations-title">Support conversations</h2>
    <p>Send a private message and return here to read replies. Never include passwords, reset links, or payment card details. If a send is interrupted, check your conversations before sending again.</p>
    <p className="text-sm">You can have up to 10 open conversations. Closed conversations may be removed after 90 days.</p>
    {isAdmin && <div className="flex flex-wrap gap-2" aria-label="Support view">
      <Button type="button" variant={admin ? 'outline' : 'primary'} disabled={viewLocked} aria-pressed={!admin} onClick={() => setAdmin(false)}>My conversations</Button>
      <Button type="button" variant={admin ? 'primary' : 'outline'} disabled={viewLocked} aria-pressed={admin} onClick={() => setAdmin(true)}>Admin queue</Button>
    </div>}
    {isAdmin && admin && <WorkflowStatusPanel accountId={accountId} />}
    <ConversationView key={String(admin)} accountId={accountId} admin={admin} onLockChange={setViewLocked} />
  </section>;
}

function ConversationView({ accountId, admin, onLockChange }: { accountId: string; admin: boolean; onLockChange: (locked: boolean) => void }) {
  const session = useMemo(getSessionSnapshot, []);
  const active = useRef(true);
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const more = useRef<AbortController | null>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const createTitle = useRef<HTMLHeadingElement>(null);
  const [items, setItems] = useState<SupportSummary[]>([]);
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [listAttempt, setListAttempt] = useState(0);
  const [queueFilter, setQueueFilter] = useState<'needs' | 'all'>('needs');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportDetail | null>(null);
  const [detailState, setDetailState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [creating, setCreating] = useState(false);
  const [category, setCategory] = useState<SupportCategory>('account');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  useEffect(() => { onLockChange(busy || !!pending); }, [busy, pending, onLockChange]);
  const current = () => active.current && isCurrentSession(session) && useAccountStore.getState().account?.id === accountId
    && (!admin || useAccountStore.getState().account?.isAdmin === true);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; read.current?.abort(); write.current?.abort(); more.current?.abort(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    read.current = controller;
    more.current?.abort(); more.current = null;
    setLoadingMore(false); setMoreFailed(false); setListState('loading');
    void supportApi.list(accountId, admin, controller.signal, 0, admin && queueFilter === 'needs' ? true : undefined).then(data => {
      if (!controller.signal.aborted && current()) {
        setItems(data); setOffset(data.length); setHasMore(admin && data.length === 100); setListState('ready');
      }
    }).catch(() => { if (!controller.signal.aborted && current()) setListState('error'); });
    return () => controller.abort();
    // Each view is keyed by account and role.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, admin, listAttempt, queueFilter]);

  async function loadMore() {
    if (!admin || more.current || !current()) return;
    const controller = new AbortController();
    more.current = controller;
    setLoadingMore(true); setMoreFailed(false);
    try {
      const data = await supportApi.list(accountId, true, controller.signal, offset, queueFilter === 'needs' ? true : undefined);
      if (controller.signal.aborted || !current()) return;
      setItems(previous => [...previous, ...data.filter(item => !previous.some(existing => existing.id === item.id))]);
      setOffset(offset + data.length); setHasMore(data.length === 100);
    } catch {
      if (!controller.signal.aborted && current()) setMoreFailed(true);
    } finally {
      if (more.current === controller) {
        more.current = null;
        if (!controller.signal.aborted && current()) setLoadingMore(false);
      }
    }
  }

  const detailId = detail?.id;
  useEffect(() => { if (detailState === 'ready' && detailId !== undefined) detailTitle.current?.focus(); }, [detailState, detailId]);
  useEffect(() => { if (creating) createTitle.current?.focus(); }, [creating]);

  function open(id: string, keepMessage = false) {
    if (write.current || !current()) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setSelected(id); setCreating(false); setDetail(null); setDetailState('loading');
    setPending(null); setFailed(false); setRejection(null); setConfirmClose(false);
    if (!keepMessage) { setMessage(''); setNotice(''); }
    void supportApi.detail(accountId, admin, id, controller.signal).then(data => {
      if (!controller.signal.aborted && current()) { setDetail(data); setDetailState('ready'); }
    }).catch(() => { if (!controller.signal.aborted && current()) setDetailState('error'); });
  }

  function newConversation() {
    if (write.current) return;
    read.current?.abort();
    setSelected(null); setDetail(null); setDetailState('idle'); setCreating(true);
    setPending(null); setFailed(false); setRejection(null); setNotice(''); setConfirmClose(false); setMessage(''); setSubject(''); setCategory('account');
  }

  async function execute(operation: Pending) {
    if (write.current || !current()) return;
    more.current?.abort(); more.current = null; setLoadingMore(false);
    const controller = new AbortController();
    write.current = controller;
    setBusy(true); setFailed(false); setRejection(null); setConfirmStop(false); setPending(operation); setNotice('');
    try {
      const result = operation.kind === 'create' ? await supportApi.create(accountId, {
        requestId: operation.requestId, category: operation.category, subject: operation.subject, message: operation.message,
      }, controller.signal) : operation.kind === 'reply' ? await supportApi.reply(accountId, admin, operation.id, {
        requestId: operation.requestId, message: operation.message, revision: operation.revision,
      }, controller.signal) : await supportApi.close(accountId, admin, operation.id, operation.revision, controller.signal);
      if (controller.signal.aborted || !current()) return;
      setItems(previous => [result, ...previous.filter(item => item.id !== result.id)]);
      if (admin && queueFilter === 'needs') setListAttempt(value => value + 1);
      setDetail(result); setSelected(result.id); setDetailState('ready'); setCreating(false);
      setPending(null); setMessage(''); setSubject(''); setConfirmClose(false);
      setNotice(operation.kind === 'close' ? 'Conversation closed.' : 'Message sent.');
    } catch (error) {
      if (controller.signal.aborted || !current()) return;
      if (isSupportConflict(error) && operation.kind !== 'create') {
        setPending(null); setConfirmClose(false);
        setNotice('This conversation changed. Review the latest messages before sending again.');
        // Release the write lock before requesting the current revision.
        write.current = null;
        open(operation.id, true);
      } else if (supportRejection(error)) {
        setPending(null); setRejection(supportRejection(error)); setConfirmClose(false);
      } else {
        setFailed(true);
      }
    } finally {
      if (write.current === controller) write.current = null;
      if (!controller.signal.aborted && current()) setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || busy || !message.trim()) return;
    if (creating && subject.trim()) void execute({ kind: 'create', requestId: supportRequestId(), category, subject: subject.trim(), message: message.trim() });
    else if (detail?.status === 'open') void execute({ kind: 'reply', requestId: supportRequestId(), id: detail.id, revision: detail.revision, message: message.trim() });
  }

  function stopRetrying() {
    if (!pending || busy) return;
    const id = pending.kind === 'create' ? null : pending.id;
    setPending(null); setFailed(false); setConfirmStop(false);
    setNotice('The earlier request may have completed. Check the refreshed conversation before sending again.');
    setListAttempt(value => value + 1);
    if (id) open(id, true);
  }

  function changeQueueFilter(value: 'needs' | 'all') {
    if (busy || pending || value === queueFilter) return;
    read.current?.abort(); more.current?.abort(); more.current = null;
    setSelected(null); setDetail(null); setDetailState('idle'); setMessage(''); setNotice('');
    setPending(null); setFailed(false); setRejection(null); setConfirmClose(false);
    setListState('loading'); setQueueFilter(value);
  }

  return <div className="space-y-4">
    {admin && <div role="group" aria-label="Filter support queue" className="flex flex-wrap gap-2">
      <Button type="button" variant={queueFilter === 'needs' ? 'primary' : 'outline'} aria-pressed={queueFilter === 'needs'}
        disabled={busy || !!pending} onClick={() => changeQueueFilter('needs')}>Needs reply</Button>
      <Button type="button" variant={queueFilter === 'all' ? 'primary' : 'outline'} aria-pressed={queueFilter === 'all'}
        disabled={busy || !!pending} onClick={() => changeQueueFilter('all')}>All conversations</Button>
    </div>}
    {listState === 'loading' && <p role="status">Loading conversations…</p>}
    {listState === 'error' && <div role="alert"><p>Conversations could not be loaded.</p>
      <Button type="button" variant="outline" onClick={() => setListAttempt(value => value + 1)}>Retry conversations</Button></div>}
    {listState === 'ready' && <>
      {!admin && <Button type="button" variant="outline" disabled={busy || !!pending} onClick={newConversation}>New conversation</Button>}
      {items.length === 0 ? <p>{admin ? queueFilter === 'needs' ? 'No conversations need a reply.' : 'The support queue is empty.' : 'You have no support conversations yet.'}</p> :
        <ul aria-label={admin ? 'Support queue' : 'Your conversations'} className="space-y-2">
          {items.map(item => <li key={item.id}><button type="button" className="text-left underline" disabled={busy || !!pending}
            aria-current={selected === item.id ? 'true' : undefined} onClick={() => open(item.id)}>
            {item.subject} · {categories[item.category]} · {item.status}{admin && item.accountId ? ` · ${item.accountId}` : ''}{admin && item.needsReply ? ' · Needs reply' : ''}</button></li>)}
        </ul>}
      {admin && hasMore && <>
        {moreFailed && <p role="alert">More conversations could not be loaded.</p>}
        <Button type="button" variant="outline" disabled={loadingMore || busy || !!pending} onClick={() => void loadMore()}>
          {loadingMore ? 'Loading more…' : moreFailed ? 'Retry loading more' : 'Load more conversations'}</Button>
      </>}
      <Button type="button" variant="ghost" disabled={busy || !!pending} onClick={() => setListAttempt(value => value + 1)}>Refresh list</Button>
    </>}
    {notice && <p role="status">{notice}</p>}
    {rejection && <div role="alert"><p>{rejection}</p>
      <Button type="button" variant="outline" disabled={busy} onClick={() => {
        setRejection(null); setListAttempt(value => value + 1);
        if (selected) open(selected, true);
      }}>Refresh conversations</Button></div>}
    {creating && <form onSubmit={submit} className="space-y-3">
      <h3 tabIndex={-1} ref={createTitle}>New support conversation</h3>
      <label className="block">Category<select className={field} value={category} disabled={!!pending} onChange={event => setCategory(event.target.value as SupportCategory)}>
        {SUPPORT_CATEGORIES.map(value => <option key={value} value={value}>{categories[value]}</option>)}
      </select></label>
      <label className="block">Subject<input className={field} required maxLength={120} value={subject} disabled={!!pending} onChange={event => setSubject(event.target.value)} /></label>
      <label className="block">Message<textarea className={field} required maxLength={4000} rows={5} value={message} disabled={!!pending} onChange={event => setMessage(event.target.value)} /></label>
      <Button type="submit" disabled={busy || !!pending || listState !== 'ready' || !subject.trim() || !message.trim()}>Send message</Button>
    </form>}
    {detailState === 'loading' && <p role="status">Loading conversation…</p>}
    {detailState === 'error' && selected && <div role="alert"><p>Conversation could not be loaded.</p>
      <Button type="button" variant="outline" onClick={() => open(selected, true)}>Retry conversation</Button></div>}
    {detailState === 'ready' && detail && <section aria-label="Conversation details" className="space-y-3">
      <h3 ref={detailTitle} tabIndex={-1}>{detail.subject}</h3>
      <p>{categories[detail.category]} · {detail.status}</p>
      {admin && detail.accountId && <p className="text-sm">Account {detail.accountId}</p>}
      {admin && detail.needsReply && <p className="text-sm">Needs reply</p>}
      <ol aria-label="Messages" className="space-y-3">
        {detail.messages.map(entry => <li key={entry.id} className="rounded-lg border border-[rgb(var(--card-border))] p-3">
          <p className="text-sm">{entry.author === 'support' ? 'Support' : 'User'} · {date(entry.createdAt)}</p>
          <p className="whitespace-pre-wrap break-words">{entry.message}</p>
        </li>)}
      </ol>
      {detail.status === 'open' && <>
        <form onSubmit={submit} className="space-y-3">
          <label className="block">Reply<textarea className={field} required maxLength={4000} rows={4} value={message} disabled={!!pending} onChange={event => setMessage(event.target.value)} /></label>
          <Button type="submit" disabled={busy || !!pending || !message.trim()}>Send reply</Button>
        </form>
        {!confirmClose ? <Button type="button" variant="outline" disabled={busy || !!pending} onClick={() => setConfirmClose(true)}>Close conversation</Button> :
          <div className="flex flex-wrap gap-2"><p>Close this conversation?</p>
            <Button type="button" disabled={busy || !!pending} onClick={() => void execute({ kind: 'close', id: detail.id, revision: detail.revision })}>Confirm close</Button>
            <Button type="button" variant="outline" disabled={busy || !!pending} onClick={() => setConfirmClose(false)}>Cancel</Button></div>}
      </>}
    </section>}
    {busy && <p role="status">Saving…</p>}
    {failed && pending && <div role="alert" className="space-y-2">
      <p>The request could not be confirmed. Retry the same request to avoid sending it twice.</p>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void execute(pending)}>Retry request</Button>
      {!confirmStop ? <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirmStop(true)}>Stop retrying</Button> :
        <div className="space-y-2"><p>The request may already have completed. Refresh and check before sending again.</p>
          <Button type="button" variant="outline" onClick={stopRetrying}>Refresh and check</Button>
          <Button type="button" variant="ghost" onClick={() => setConfirmStop(false)}>Cancel</Button></div>}
    </div>}
  </div>;
}
