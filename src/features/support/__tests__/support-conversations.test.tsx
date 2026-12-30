import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupportConversations } from '@/features/support/SupportConversations';
import { supportApi, type SupportDetail } from '@/features/support/supportApi';
import { useAccountStore } from '@/shared/state/accountStore';
import { advanceSession } from '@/shared/api/unauthorized';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';

const account = (id: string, isAdmin = false) => ({ id, email: id + '@example.test', isAdmin, createdAt: '', lastLoginAt: null });
const thread: SupportDetail = { id: 'thread-1', category: 'payment', subject: 'Report payment', status: 'open', revision: 1,
  updatedAt: 1700000000, messages: [{ id: 'message-1', author: 'user', message: 'My report is pending.', createdAt: 1700000000 }] };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const conflict = () => new ApiError({ kind: 'unknown', message: 'conflict', status: 409 });

beforeEach(() => {
  advanceSession('a');
  useAccountStore.setState({ account: account('a'), status: 'authenticated' });
  vi.spyOn(supportApi, 'list').mockResolvedValue([]);
  vi.spyOn(supportApi, 'detail').mockResolvedValue(thread);
  vi.spyOn(supportApi, 'create').mockResolvedValue(thread);
  vi.spyOn(supportApi, 'reply').mockResolvedValue({ ...thread, revision: 2 });
  vi.spyOn(supportApi, 'close').mockResolvedValue({ ...thread, revision: 2, status: 'closed' });
});
afterEach(() => {
  vi.restoreAllMocks();
  advanceSession(null);
  useAccountStore.setState({ account: null, status: 'anonymous' });
});

describe('support conversations', () => {
  it('shows scheduled workflow status only in the admin view and retries failures', async () => {
    const status = vi.spyOn(supportApi, 'workflowStatus').mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ workflows: [{ workflow: 'operational', outcome: 'overdue', scheduledAt: null, maxAgeSeconds: 10800 }],
        incidents: [{ workflow: 'operational', initialOutcome: 'overdue', startedAt: 1700000000, recoveredAt: null },
          { workflow: 'availability', initialOutcome: 'unavailable', startedAt: 1690000000, recoveredAt: 1690000100 }] });
    const view = render(<SupportConversations />);
    expect(status).not.toHaveBeenCalled();
    act(() => useAccountStore.setState({ account: account('a', true) }));
    fireEvent.click(screen.getByRole('button', { name: 'Admin queue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Workflow status is unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh workflow status' }));
    expect(await screen.findByText(/Operational monitoring · overdue · No valid timestamp/)).toBeInTheDocument();
    expect(screen.getByText(/Operational monitoring · overdue · detected .* ongoing/)).toBeInTheDocument();
    expect(screen.getByText(/Public availability · unavailable · detected .* recovered/)).toBeInTheDocument();
    act(() => useAccountStore.setState({ account: account('b'), status: 'authenticated' }));
    expect(screen.queryByRole('heading', { name: 'Scheduled workflow status' })).not.toBeInTheDocument();
    view.unmount();
  });
  it('requires a signed-in account and exposes the admin queue only for admins', async () => {
    useAccountStore.setState({ account: null, status: 'anonymous' });
    const view = render(<SupportConversations />);
    expect(screen.queryByRole('heading', { name: 'Support conversations' })).not.toBeInTheDocument();
    expect(supportApi.list).not.toHaveBeenCalled();
    act(() => useAccountStore.setState({ account: account('a'), status: 'authenticated' }));
    await screen.findByText('You have no support conversations yet.');
    expect(screen.queryByRole('button', { name: 'Admin queue' })).not.toBeInTheDocument();
    act(() => useAccountStore.setState({ account: account('a', true) }));
    fireEvent.click(screen.getByRole('button', { name: 'Admin queue' }));
    await screen.findByText('No conversations need a reply.');
    expect(supportApi.list).toHaveBeenLastCalledWith('a', true, expect.any(AbortSignal), 0, true);
    expect(screen.queryByRole('button', { name: 'New conversation' })).not.toBeInTheDocument();
    view.unmount();
  });

  it('retries an uncertain create with the same UUID and payload and renders messages as text', async () => {
    vi.mocked(supportApi.create).mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({
      ...thread, messages: [{ ...thread.messages[0], message: '<script>hello</script>' }],
    });
    render(<SupportConversations />);
    fireEvent.click(await screen.findByRole('button', { name: 'New conversation' }));
    expect(screen.getByRole('heading', { name: 'New support conversation' })).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'payment' } });
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Report payment' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: '<script>hello</script>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    const retry = await screen.findByRole('button', { name: 'Retry request' });
    expect(screen.getByLabelText('Message')).toBeDisabled();
    const first = vi.mocked(supportApi.create).mock.calls[0];
    expect(first[0]).toBe('a');
    expect(first[1]).toEqual({ requestId: expect.stringMatching(uuid), category: 'payment', subject: 'Report payment', message: '<script>hello</script>' });
    fireEvent.click(retry);
    const details = await screen.findByRole('region', { name: 'Conversation details' });
    expect(vi.mocked(supportApi.create).mock.calls[1][1]).toEqual(first[1]);
    expect(within(details).getByText('<script>hello</script>')).toBeVisible();
    expect(details.querySelector('script')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Message sent.');
  });

  it('refreshes a conflicting revision without losing the reply draft', async () => {
    vi.mocked(supportApi.list).mockResolvedValue([thread]);
    vi.mocked(supportApi.detail).mockResolvedValueOnce(thread).mockResolvedValueOnce({ ...thread, revision: 3 });
    vi.mocked(supportApi.reply).mockRejectedValueOnce(conflict());
    render(<SupportConversations />);
    fireEvent.click(await screen.findByRole('button', { name: /Report payment/ }));
    const reply = await screen.findByLabelText('Reply');
    fireEvent.change(reply, { target: { value: 'Please check again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await screen.findByText(/This conversation changed/);
    await waitFor(() => expect(screen.getByLabelText('Reply')).toHaveValue('Please check again'));
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(supportApi.reply).toHaveBeenLastCalledWith('a', false, 'thread-1', {
      requestId: expect.stringMatching(uuid), message: 'Please check again', revision: 3,
    }, expect.any(AbortSignal)));
    expect(vi.mocked(supportApi.reply).mock.calls[0][3].requestId).not.toBe(vi.mocked(supportApi.reply).mock.calls[1][3].requestId);
  });

  it('requires confirmation to close and prevents replies to closed conversations', async () => {
    vi.mocked(supportApi.list).mockResolvedValue([thread]);
    render(<SupportConversations />);
    fireEvent.click(await screen.findByRole('button', { name: /Report payment/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close conversation' }));
    expect(supportApi.close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm close' }));
    await screen.findByText('Conversation closed.');
    expect(supportApi.close).toHaveBeenCalledWith('a', false, 'thread-1', 1, expect.any(AbortSignal));
    expect(screen.queryByLabelText('Reply')).not.toBeInTheDocument();
  });

  it('keeps an uncertain send available when an admin changes views', async () => {
    useAccountStore.setState({ account: account('a', true), status: 'authenticated' });
    vi.mocked(supportApi.create).mockRejectedValueOnce(new Error('timeout'));
    render(<SupportConversations />);
    fireEvent.click(await screen.findByRole('button', { name: 'New conversation' }));
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Question' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Details' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Retry request' });
    expect(screen.getByRole('button', { name: 'Admin queue' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop retrying' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh and check' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Admin queue' })).toBeEnabled());
    expect(screen.getByText(/earlier request may have completed/)).toBeVisible();
  });

  it('ignores late responses and aborts requests when the account changes', async () => {
    let finish!: (value: SupportDetail[]) => void;
    vi.mocked(supportApi.list).mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce([]);
    render(<SupportConversations />);
    const signal = vi.mocked(supportApi.list).mock.calls[0][2];
    act(() => { advanceSession('b'); useAccountStore.setState({ account: account('b'), status: 'authenticated' }); });
    await screen.findByText('You have no support conversations yet.');
    expect(signal.aborted).toBe(true);
    await act(async () => { finish([thread]); });
    expect(screen.queryByRole('button', { name: /Report payment/ })).not.toBeInTheDocument();
  });

  it('loads and retries additional admin queue pages without duplicating conversations', async () => {
    useAccountStore.setState({ account: account('a', true), status: 'authenticated' });
    const first = Array.from({ length: 100 }, (_, index) => ({ ...thread, id: `thread-${index}`, subject: `Question ${index}`, accountId: `owner-${index}` }));
    vi.mocked(supportApi.list).mockResolvedValueOnce([]).mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([first[99], { ...thread, id: 'last', subject: 'Last question' }]);
    render(<SupportConversations />);
    await screen.findByText('You have no support conversations yet.');
    fireEvent.click(screen.getByRole('button', { name: 'Admin queue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load more conversations' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry loading more' }));
    expect(await screen.findByRole('button', { name: /Last question/ })).toBeVisible();
    expect(screen.getAllByRole('button', { name: /Question 99 ·/ })).toHaveLength(1);
    expect(supportApi.list).toHaveBeenLastCalledWith('a', true, expect.any(AbortSignal), 100, true);
    expect(screen.queryByRole('button', { name: 'Load more conversations' })).not.toBeInTheDocument();
  });

  it('resets the admin filter and pagination and refreshes needs-reply after a reply', async () => {
    useAccountStore.setState({ account: account('a', true), status: 'authenticated' });
    const needs = { ...thread, accountId: 'owner', needsReply: true };
    vi.mocked(supportApi.list).mockResolvedValueOnce([]).mockResolvedValueOnce([needs])
      .mockResolvedValueOnce([needs]).mockResolvedValueOnce([needs]).mockResolvedValueOnce([]);
    vi.mocked(supportApi.detail).mockResolvedValue(needs);
    vi.mocked(supportApi.reply).mockResolvedValue({ ...needs, revision: 2, needsReply: false });
    render(<SupportConversations />);
    await screen.findByText('You have no support conversations yet.');
    fireEvent.click(screen.getByRole('button', { name: 'Admin queue' }));
    await screen.findByRole('button', { name: /Report payment/ });
    expect(screen.getByRole('button', { name: 'Needs reply' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'All conversations' }));
    await screen.findByRole('button', { name: /Report payment/ });
    expect(supportApi.list).toHaveBeenLastCalledWith('a', true, expect.any(AbortSignal), 0, undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Needs reply' }));
    await screen.findByRole('button', { name: /Report payment/ });
    fireEvent.click(screen.getByRole('button', { name: /Report payment/ }));
    fireEvent.change(await screen.findByLabelText('Reply'), { target: { value: 'We are checking.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await screen.findByText('No conversations need a reply.');
    expect(screen.getByText('Message sent.')).toBeVisible();
    expect(supportApi.list).toHaveBeenLastCalledWith('a', true, expect.any(AbortSignal), 0, true);
  });

  it('retries failed reads and permits correction after a rejected write', async () => {
    vi.mocked(supportApi.list).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(supportApi.create).mockRejectedValueOnce(new ApiError({ kind: 'rate-limited', message: 'limit', status: 429 }));
    render(<SupportConversations />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry conversations' }));
    fireEvent.click(await screen.findByRole('button', { name: 'New conversation' }));
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Question' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Details' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText(/A support limit was reached/)).toBeVisible();
    expect(screen.getByLabelText('Message')).toBeEnabled();
  });

  it('binds every API request to the expected account and admin route', async () => {
    vi.restoreAllMocks();
    const get = vi.spyOn(cfApi.client, 'get').mockResolvedValue({ data: { conversations: [thread], ...thread } });
    const post = vi.spyOn(cfApi.client, 'post').mockResolvedValue({ data: thread });
    const signal = new AbortController().signal;
    await supportApi.list('a', true, signal);
    await supportApi.detail('a', true, 'thread-1', signal);
    await supportApi.create('a', { requestId: 'id', category: 'payment', subject: 'subject', message: 'message' }, signal);
    await supportApi.reply('a', true, 'thread-1', { requestId: 'id', message: 'reply', revision: 1 }, signal);
    await supportApi.close('a', true, 'thread-1', 1, signal);
    const options = { headers: { 'X-Support-Account': 'a' }, signal };
    expect(get).toHaveBeenCalledWith('/support/admin/conversations', options);
    expect(get).toHaveBeenCalledWith('/support/admin/conversations/thread-1', options);
    expect(post).toHaveBeenCalledWith('/support/conversations', expect.any(Object), options);
    expect(post).toHaveBeenCalledWith('/support/admin/conversations/thread-1/messages', expect.any(Object), options);
    expect(post).toHaveBeenCalledWith('/support/admin/conversations/thread-1/close', { revision: 1 }, options);
  });
});
