import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SearchPage } from '@/features/search/Search';
import { cfApi } from '@/shared/api/api';
import type { CFUser } from '@/shared/types';

vi.mock('@/shared/api/api', () => ({
  cfApi: {
    getUserInfo: vi.fn(),
  },
}));

vi.mock('@/features/appearance/components/Atmosphere', () => ({
  Atmosphere: () => null,
}));

vi.mock('@/shared/components/Stagger', () => ({
  StaggerContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

function makeUser(handle: string): CFUser {
  return {
    handle,
    contribution: 0,
    rank: 'specialist',
    rating: 1500,
    maxRank: 'specialist',
    maxRating: 1500,
    lastOnlineTimeSeconds: 0,
    registrationTimeSeconds: 0,
    friendOfCount: 0,
    avatar: '',
  };
}

function getInput(): HTMLInputElement {
  return screen.getByLabelText('Codeforces handle') as HTMLInputElement;
}

async function advanceDebounce(ms = 300) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(localStorage.getItem).mockReturnValue(null);
  vi.mocked(cfApi.getUserInfo).mockResolvedValue(makeUser('tourist'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SearchPage', () => {
  it('previews an unrated profile without presenting a zero rating', async () => {
    vi.mocked(cfApi.getUserInfo).mockResolvedValue({ ...makeUser('unrated'), rank: 'unrated', rating: 0, maxRank: 'unrated', maxRating: 0 });
    render(<SearchPage onUserFound={vi.fn()} onNavigate={vi.fn()} />);
    fireEvent.change(getInput(), { target: { value: 'unrated' } });
    await advanceDebounce();
    expect(screen.getByRole('button', { name: /unrated/i })).toHaveTextContent('Unrated');
  });

  it('previews a typed handle without navigating away', async () => {
    const onUserFound = vi.fn();
    const onNavigate = vi.fn();
    render(<SearchPage onUserFound={onUserFound} onNavigate={onNavigate} />);

    fireEvent.change(getInput(), { target: { value: 'tourist' } });
    await advanceDebounce();

    expect(cfApi.getUserInfo).toHaveBeenCalledWith('tourist', expect.any(AbortSignal));
    expect(onUserFound).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('commits the handle and navigates to the overview on explicit submit', async () => {
    const onUserFound = vi.fn();
    const onNavigate = vi.fn();
    render(<SearchPage onUserFound={onUserFound} onNavigate={onNavigate} />);

    fireEvent.change(getInput(), { target: { value: 'tourist' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    });

    expect(onUserFound).toHaveBeenCalledWith('tourist', expect.objectContaining({ handle: 'tourist' }));
    expect(onNavigate).toHaveBeenCalledWith('overview');
  });

  it('renders safely when recent searches storage holds corrupt JSON', () => {
    vi.mocked(localStorage.getItem).mockImplementation(key =>
      key === 'cf-recent-searches' ? '{not-json' : null
    );

    expect(() => render(<SearchPage onUserFound={vi.fn()} onNavigate={vi.fn()} />)).not.toThrow();
    expect(getInput()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recent searches' })).not.toBeInTheDocument();
  });

  it('keeps the latest preview result when an older response resolves late', async () => {
    const pending = new Map<string, (user: CFUser) => void>();
    vi.mocked(cfApi.getUserInfo).mockImplementation(
      handle =>
        new Promise<CFUser>(resolve => {
          pending.set(handle, resolve);
        })
    );

    render(<SearchPage onUserFound={vi.fn()} onNavigate={vi.fn()} />);

    fireEvent.change(getInput(), { target: { value: 'alpha' } });
    await advanceDebounce();

    fireEvent.change(getInput(), { target: { value: 'beta' } });
    await advanceDebounce();

    expect(pending.has('alpha')).toBe(true);
    expect(pending.has('beta')).toBe(true);
    const alphaSignal = vi.mocked(cfApi.getUserInfo).mock.calls.find(([handle]) => handle === 'alpha')?.[1];
    expect(alphaSignal?.aborted).toBe(true);

    await act(async () => {
      pending.get('beta')!(makeUser('beta'));
    });
    expect(screen.getByText('beta')).toBeInTheDocument();

    await act(async () => {
      pending.get('alpha')!(makeUser('alpha'));
    });
    expect(screen.queryByText('alpha')).not.toBeInTheDocument();
    expect(screen.getByText('beta')).toBeInTheDocument();
  });


  it('opens the specific example that was selected', async () => {
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    const onUserFound = vi.fn();
    render(<SearchPage onUserFound={onUserFound} onNavigate={vi.fn()} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Benq' }));
    });

    expect(cfApi.getUserInfo).toHaveBeenLastCalledWith('Benq');
    expect(onUserFound).toHaveBeenCalledWith('Benq', expect.objectContaining({ handle: 'Benq' }));
  });

  it('keeps lookup errors visible when focus moves away from the handle', async () => {
    vi.mocked(cfApi.getUserInfo).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
    render(<SearchPage onUserFound={vi.fn()} onNavigate={vi.fn()} />);

    fireEvent.change(getInput(), { target: { value: 'missing' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    });
    screen.getByRole('button', { name: 'Benq' }).focus();

    expect(screen.getByRole('alert')).toHaveTextContent('User not found. Check the handle.');
  });

  it('keeps search open when the tracker cannot load the profile', async () => {
    const onNavigate = vi.fn();
    render(<SearchPage onUserFound={vi.fn().mockResolvedValue(false)} onNavigate={onNavigate} />);

    fireEvent.change(getInput(), { target: { value: 'tourist' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    });

    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled();
  });
});
