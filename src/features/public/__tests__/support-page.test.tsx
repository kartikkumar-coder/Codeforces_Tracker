import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SupportPage } from '@/features/public/SupportPage';
import { isPublicSupportEmail } from '@/features/public/supportContact';
import { onOpenAuthDialog } from '@/shared/events/authDialogEvents';

function response(email: unknown, ok = true) {
  return { ok, json: async () => ({ email }) } as Response;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('public support', () => {
  it('shows accessible guidance and a configured contact without sending credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response('help+reports@example.com'));
    vi.stubGlobal('fetch', fetchMock);
    const navigate = vi.fn();
    const auth = vi.fn();
    const unsubscribe = onOpenAuthDialog(auth);
    try {
      render(<SupportPage onNavigate={navigate} />);
      expect(screen.getByRole('heading', { name: 'Help and support' })).toHaveFocus();
      expect(await screen.findByRole('link', { name: 'Email support at help+reports@example.com' }))
        .toHaveAttribute('href', 'mailto:help+reports@example.com');
      expect(fetchMock).toHaveBeenCalledWith('/api/support', expect.objectContaining({ credentials: 'omit', cache: 'no-store' }));
      fireEvent.click(screen.getByRole('button', { name: 'Open sign in' }));
      expect(auth).toHaveBeenCalledOnce();
      fireEvent.click(screen.getByRole('link', { name: 'Open Practice' }));
      fireEvent.click(screen.getByRole('link', { name: 'Open Pricing' }));
      expect(navigate.mock.calls).toEqual([['practice'], ['pricing']]);
    } finally { unsubscribe(); }
  });

  it('does not invent a contact when none is configured', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(null)));
    render(<SupportPage onNavigate={vi.fn()} />);
    expect(await screen.findByText(/has not been configured/)).toBeVisible();
    expect(screen.queryByRole('link', { name: /Email support/ })).not.toBeInTheDocument();
  });

  it('rejects unsafe responses and permits a retry', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response('help@example.com?bcc=evil@example.com'))
      .mockResolvedValueOnce(response(null, false)).mockResolvedValueOnce(response('help@example.com'));
    vi.stubGlobal('fetch', fetchMock);
    render(<SupportPage onNavigate={vi.fn()} />);
    await screen.findByRole('button', { name: 'Retry contact lookup' });
    fireEvent.click(screen.getByRole('button', { name: 'Retry contact lookup' }));
    await screen.findByRole('button', { name: 'Retry contact lookup' });
    fireEvent.click(screen.getByRole('button', { name: 'Retry contact lookup' }));
    expect(await screen.findByRole('link', { name: /Email support/ })).toHaveAttribute('href', 'mailto:help@example.com');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('aborts a pending lookup on unmount and ignores its late response', async () => {
    let finish: ((value: Response) => void) | undefined;
    const fetchMock = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const view = render(<SupportPage onNavigate={vi.fn()} />);
    const signal = fetchMock.mock.calls[0] as unknown as [string, { signal: AbortSignal }];
    view.unmount();
    expect(signal[1].signal.aborted).toBe(true);
    await act(async () => { finish?.(response('late@example.com')); });
    await waitFor(() => expect(screen.queryByRole('link', { name: /Email support/ })).not.toBeInTheDocument());
  });

  it.each(['a@localhost', 'a..b@example.com', 'a@example.com\n', 'a%0a@example.com',
    'a@example.com?subject=x', 'Name <a@example.com>', 'a@-bad.com'])('rejects %s', value => {
    expect(isPublicSupportEmail(value)).toBe(false);
  });
});
