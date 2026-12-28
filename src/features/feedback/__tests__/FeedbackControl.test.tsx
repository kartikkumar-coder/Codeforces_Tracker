import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FeedbackControl } from '@/features/feedback/FeedbackControl';

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value() { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); },
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

function fill() {
  render(<FeedbackControl />);
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'practice' } });
  fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'confusing' } });
  fireEvent.change(screen.getByLabelText('Details (optional)'), { target: { value: 'The next step was unclear.' } });
}

describe('voluntary feedback', () => {
  it('requires consent and sends only the selected fields without cookies or referrer', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);
    fill();
    const send = screen.getByRole('button', { name: 'Submit feedback' });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(send);
    expect(await screen.findByRole('status')).toHaveTextContent(/saved for review/);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/general/feedback');
    expect(options.credentials).toBe('omit');
    expect(options.referrerPolicy).toBe('no-referrer');
    expect(JSON.parse(String(options.body))).toEqual({
      area: 'practice', category: 'confusing', message: 'The next step was unclear.', consent: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send feedback' })).toHaveFocus());
  });

  it('keeps the draft and allows a manual retry after failure', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);
    fill();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be confirmed/);
    expect(screen.getByLabelText('Details (optional)')).toHaveValue('The next step was unclear.');
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/saved for review/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = fetchMock.mock.calls[0][1] as RequestInit;
    const retry = fetchMock.mock.calls[1][1] as RequestInit;
    expect(first.headers).toEqual(retry.headers);
    expect(first.headers).toMatchObject({ 'X-Feedback-Submission': expect.stringMatching(/^[a-f0-9]{64}$/) });
  });

  it('uses a fresh identifier when the draft changes after uncertain delivery', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);
    fill();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be confirmed/);
    fireEvent.change(screen.getByLabelText('Details (optional)'), { target: { value: 'A different issue.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/saved for review/);
    const first = fetchMock.mock.calls[0][1] as RequestInit;
    const next = fetchMock.mock.calls[1][1] as RequestInit;
    expect(first.headers).not.toEqual(next.headers);
  });

  it('locks the submitted draft while delivery is pending and retries it after closing', async () => {
    const fetchMock = vi.fn().mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValueOnce({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);
    fill();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(screen.getByLabelText('Details (optional)')).toBeDisabled();
    expect(screen.getByLabelText('Area')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/saved for review/);
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers)
      .toEqual((fetchMock.mock.calls[1][1] as RequestInit).headers);
  });

  it('reports capacity limits and requires fresh consent after closing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    fill();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/capacity/);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await waitFor(() => expect(screen.getByRole('checkbox')).not.toBeChecked());
  });
});
