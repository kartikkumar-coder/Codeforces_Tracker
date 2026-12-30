import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PeerStudyPanel } from '@/features/account/components/PeerStudyPanel';
import { peerStudyApi, type StudyChallenge } from '@/features/account/peerStudyApi';

vi.mock('@/features/account/peerStudyApi', () => ({
  peerStudyApi: {
    list: vi.fn(), create: vi.fn(), preview: vi.fn(), accept: vi.fn(), update: vi.fn(), revoke: vi.fn(),
  },
}));

const challenge: StudyChallenge = {
  id: 'challenge-1', topicId: 'graphs', role: 'owner', status: 'active', otherHandle: 'Bob',
  ownGoal: { target: 3, completed: 0 }, otherGoal: { target: 4, completed: 2 }, expiresAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(peerStudyApi.list).mockResolvedValue([]);
});

describe('optional peer study', () => {
  it('shares only after an explicit create and displays the single-use code', async () => {
    vi.mocked(peerStudyApi.create).mockResolvedValue({ id: 'challenge-1', token: 'secret-code' });
    render(<PeerStudyPanel account="account-a" friends={['Bob']} />);
    const create = await screen.findByRole('button', { name: 'Share goal and create invitation' });
    await waitFor(() => expect(create).toBeEnabled());
    expect(peerStudyApi.create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Saved friend'), { target: { value: 'Bob' } });
    fireEvent.click(create);
    expect(await screen.findByLabelText('Single-use invitation code')).toHaveValue('secret-code');
    expect(peerStudyApi.create).toHaveBeenCalledWith(
      'account-a', 'Bob', 'implementation', { target: 3, completed: 0 }, expect.any(AbortSignal)
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss code' }));
    expect(screen.queryByLabelText('Single-use invitation code')).not.toBeInTheDocument();
  });

  it('previews before joining and invalidates the preview when the code changes', async () => {
    vi.mocked(peerStudyApi.preview).mockResolvedValue({ topicId: 'graphs', goal: { target: 5, completed: 2 } });
    vi.mocked(peerStudyApi.accept).mockResolvedValue(undefined);
    render(<PeerStudyPanel account="account-b" friends={['Alice']} />);
    const input = screen.getByLabelText('Invitation code');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'first-code' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview invitation' }));
    expect(await screen.findByText(/Inviter shared 2 of 5/)).toBeInTheDocument();
    expect(peerStudyApi.accept).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'second-code' } });
    expect(screen.queryByRole('button', { name: 'Share goal and join' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Preview invitation' }));
    await screen.findByText(/Inviter shared 2 of 5/);
    fireEvent.change(screen.getAllByLabelText('Saved friend')[1], { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Share goal and join' }));
    await waitFor(() => expect(peerStudyApi.accept).toHaveBeenCalledWith(
      'account-b', 'second-code', 'Alice', { target: 3, completed: 0 }, expect.any(AbortSignal)
    ));
  });

  it('requires confirmation to revoke and permits retry after a load failure', async () => {
    vi.mocked(peerStudyApi.list).mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce([challenge]);
    vi.mocked(peerStudyApi.revoke).mockResolvedValue(undefined);
    render(<PeerStudyPanel account="account-a" friends={['Bob']} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh challenges' }));
    expect(await screen.findByRole('heading', { name: 'Graph traversal · Bob' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke challenge' }));
    expect(peerStudyApi.revoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm revoke' }));
    await waitFor(() => expect(peerStudyApi.revoke).toHaveBeenCalledWith('account-a', 'challenge-1', expect.any(AbortSignal)));
  });

  it('aborts the old account request and ignores a late result', async () => {
    let finish: (value: StudyChallenge[]) => void = () => {};
    vi.mocked(peerStudyApi.list).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce([]);
    const view = render(<PeerStudyPanel key="a" account="a" friends={['Bob']} />);
    const signal = vi.mocked(peerStudyApi.list).mock.calls[0][1];
    view.rerender(<PeerStudyPanel key="b" account="b" friends={['Alice']} />);
    expect(signal.aborted).toBe(true);
    finish([challenge]);
    await screen.findByText('No study challenges yet.');
    expect(screen.queryByRole('heading', { name: 'Graph traversal · Bob' })).not.toBeInTheDocument();
  });

  it('shows the age of shared goals and expiry of pending invitations', async () => {
    vi.mocked(peerStudyApi.list).mockResolvedValue([
      { ...challenge, ownGoalUpdatedAt: 1_700_000_000, otherGoalUpdatedAt: null },
      { ...challenge, id: 'pending', status: 'pending', otherGoal: null, expiresAt: 1_800_000_000 },
    ]);
    render(<PeerStudyPanel account="account-a" friends={['Bob']} />);
    expect(await screen.findByText(/Your goal last updated at/)).toBeVisible();
    expect(screen.getByText('Friend’s goal last updated at an unknown time.')).toBeVisible();
    expect(screen.getByText(/Invitation expires/)).toBeVisible();
  });

  it('opens the shared topic without updating either goal or selecting a difficulty', async () => {
    vi.mocked(peerStudyApi.list).mockResolvedValue([challenge]);
    const navigate = vi.fn();
    window.addEventListener('cf-tracker:practice-topic', navigate);
    try {
      render(<PeerStudyPanel account="account-a" friends={['Bob']} />);
      const link = await screen.findByRole('link', { name: 'Open Graph traversal in Practice' });
      expect(link).toHaveAttribute('href', '/practice?topic=graphs');
      fireEvent.click(link);
      expect(navigate).toHaveBeenCalledOnce();
      expect(navigate.mock.calls[0][0].detail).toBe('graphs');
      expect(peerStudyApi.update).not.toHaveBeenCalled();
      expect(peerStudyApi.accept).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('cf-tracker:practice-topic', navigate);
    }
  });

  it('does not link an unknown topic from a stale challenge', async () => {
    vi.mocked(peerStudyApi.list).mockResolvedValue([{ ...challenge, topicId: 'unknown-topic' }]);
    render(<PeerStudyPanel account="account-a" friends={['Bob']} />);
    expect(await screen.findByRole('heading', { name: 'unknown-topic · Bob' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /Open .* in Practice/ })).not.toBeInTheDocument();
  });

  it('offers manual copying when clipboard access is unavailable', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Permission denied'));
    vi.mocked(peerStudyApi.create).mockResolvedValue({ id: 'challenge-1', token: 'secret-code' });
    render(<PeerStudyPanel account="account-a" friends={['Bob']} />);
    const create = await screen.findByRole('button', { name: 'Share goal and create invitation' });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Saved friend'), { target: { value: 'Bob' } });
    fireEvent.click(create);
    const code = await screen.findByLabelText('Single-use invitation code');
    fireEvent.click(screen.getByRole('button', { name: 'Copy invitation code' }));
    await screen.findByText(/Copy is unavailable/);
    expect(code).toHaveFocus();
    vi.restoreAllMocks();
  });
});
