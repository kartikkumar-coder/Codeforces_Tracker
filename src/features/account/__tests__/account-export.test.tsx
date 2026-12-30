import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/testing/setup';
import { cleanup } from '@testing-library/react';
import { AccountExportControl } from '@/features/account/components/AccountExportControl';
import { useAccountStore } from '@/shared/state/accountStore';
import type { AccountUser } from '@/shared/types/account';

const mocks = vi.hoisted(() => ({ download: vi.fn(), fetch: vi.fn() }));
vi.mock('@/shared/lib/utils', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/lib/utils')>(), downloadJSON: mocks.download }));
const account: AccountUser = { id: 'owner', email: 'owner@example.com', isAdmin: false, createdAt: '', lastLoginAt: null };

beforeEach(() => {
  act(() => useAccountStore.setState({ account, status: 'authenticated' }));
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks();
  useAccountStore.setState({ account: null, status: 'anonymous' });
});

function start() {
  fireEvent.click(screen.getByRole('button', { name: 'Download account data' }));
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'secret password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
}

describe('account data export', () => {
  it('reauthenticates for the displayed account and downloads only the returned data', async () => {
    const data = { version: 1, data: { account: { email: account.email } } };
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => data });
    render(<AccountExportControl />);
    start();
    expect(await screen.findByRole('status')).toHaveTextContent('download started');
    expect(mocks.fetch).toHaveBeenCalledWith('/api/auth/export-account', expect.objectContaining({
      method: 'POST', cache: 'no-store', body: JSON.stringify({ password: 'secret password' }),
      headers: expect.objectContaining({ 'X-Account-Id': 'owner', 'X-Requested-With': 'XMLHttpRequest' }),
    }));
    expect(mocks.download).toHaveBeenCalledWith(data, expect.stringMatching(/^cf-tracker-account-.*\.json$/));
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });

  it('explains size limits and clears the password on failure', async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 413 });
    render(<AccountExportControl />);
    start();
    expect(await screen.findByRole('alert')).toHaveTextContent('exceeds the download limit');
    expect(screen.getByLabelText('Current password')).toHaveValue('');
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('never downloads an old account response after an account switch', async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.fetch.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<AccountExportControl />);
    start();
    await act(async () => {
      useAccountStore.setState({ account: { ...account, id: 'other' } });
    });
    await act(async () => finish({ ok: true, json: async () => ({ version: 1, data: {} }) }));
    expect(mocks.download).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Download account data' })).toBeVisible();
  });
});
