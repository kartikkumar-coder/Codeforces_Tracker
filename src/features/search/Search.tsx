import { useState, useEffect, useRef, useCallback, type FormEvent } from 'react';
import { AlertCircle, ArrowUpRight, Calendar, Code2, History, Search, X } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { Avatar } from '@/shared/components/ui/Avatar';
import { RankBadge } from '@/shared/components/RankBadge';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { cfApi } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';
import type { CFUser } from '@/shared/types';
import { PublicLanding } from '@/features/public/PublicLanding';

type SearchOutcome =
  | { status: 'found'; user: CFUser }
  | { status: 'not-found' }
  | { status: 'backend-unavailable'; message: string }
  | { status: 'error'; message: string };

interface SearchPageProps {
  onUserFound: (handle: string, user?: CFUser) => boolean | void | Promise<boolean | void>;
  onNavigate: (page: string) => void;
  onBackendUnavailable?: (handle: string) => void;
}

const MAX_RECENT_SEARCHES = 5;
const RECENT_SEARCHES_KEY = 'cf-recent-searches';
const EXAMPLE_HANDLES = ['tourist', 'Benq', 'jiangly', 'Petr', 'ACRush', 'ecnerwala'];

function readRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_SEARCHES_KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
          .slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
}

export function SearchPage({ onUserFound, onNavigate, onBackendUnavailable }: SearchPageProps) {
  const [query, setQuery] = useState(() => typeof window === 'undefined'
    ? ''
    : new URLSearchParams(window.location.search).get('handle') ?? '');
  const [preview, setPreview] = useState<CFUser | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<{ message: string; backend: boolean } | null>(null);
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);
  const inputRef = useRef<HTMLInputElement>(null);
  const handle = query.trim();
  const debouncedHandle = useDebounce(handle, 300);
  const previewIdRef = useRef(0);
  const commitInFlightRef = useRef(false);

  const requestUser = useCallback(async (handle: string, signal?: AbortSignal): Promise<SearchOutcome> => {
    try {
      return { status: 'found', user: await (signal ? cfApi.getUserInfo(handle, signal) : cfApi.getUserInfo(handle)) };
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.kind === 'not-found') return { status: 'not-found' };
      if (apiError.kind === 'unreachable') {
        return { status: 'backend-unavailable', message: apiError.message };
      }
      return { status: 'error', message: apiError.message };
    }
  }, []);

  const updateQuery = (value: string) => {
    previewIdRef.current += 1;
    setQuery(value);
    setPreview(null);
    setSearchError(null);
  };

  const openProfile = async (requestedHandle: string, knownUser?: CFUser) => {
    if (commitInFlightRef.current) return;
    commitInFlightRef.current = true;
    updateQuery(requestedHandle);
    setIsSearching(true);
    try {
      const outcome = knownUser ? { status: 'found' as const, user: knownUser } : await requestUser(requestedHandle);
      if (outcome.status === 'found') {
        const canonicalHandle = outcome.user.handle;
        setRecentSearches(current => [
          canonicalHandle,
          ...current.filter(entry => entry.toLowerCase() !== canonicalHandle.toLowerCase()),
        ].slice(0, MAX_RECENT_SEARCHES));
        const loaded = await onUserFound(canonicalHandle, outcome.user);
        if (loaded !== false) onNavigate('overview');
      } else if (outcome.status === 'not-found') {
        setSearchError({ message: 'User not found. Check the handle.', backend: false });
      } else {
        const backend = outcome.status === 'backend-unavailable';
        setSearchError({ message: outcome.message, backend });
        if (backend) onBackendUnavailable?.(requestedHandle);
      }
    } finally {
      commitInFlightRef.current = false;
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (handle !== debouncedHandle || handle.length < 2 || commitInFlightRef.current) return;

    const previewId = ++previewIdRef.current;
    const controller = new AbortController();
    void requestUser(handle, controller.signal).then(outcome => {
      if (controller.signal.aborted || previewId !== previewIdRef.current) return;
      setPreview(outcome.status === 'found' ? outcome.user : null);
    });
    return () => {
      controller.abort();
    };
  }, [debouncedHandle, handle, requestUser]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recentSearches));
    } catch {
      // Search history remains available for this visit when browser storage is blocked.
    }
  }, [recentSearches]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (handle) void openProfile(handle, preview ?? undefined);
  };

  return (
    <>
    <PublicLanding onNavigate={onNavigate} />
    <div id="profile-discovery" tabIndex={-1} className="profile-discovery public-discovery">
      <div className="grid gap-6">
        <section aria-labelledby="profile-search-title" className="profile-hero min-w-0 rounded-3xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-8 lg:p-10">
          <div className="profile-hero-art" aria-hidden="true">
            <svg viewBox="0 0 380 260" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="profile-area" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#8c78f5" stopOpacity=".42" />
                  <stop offset="1" stopColor="#8c78f5" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="profile-line" x1="0" y1="0" x2="1" y2="0">
                  <stop stopColor="#7460db" /><stop offset="1" stopColor="#b59bff" />
                </linearGradient>
              </defs>
              <g stroke="currentColor" opacity=".13">
                {[40, 80, 120, 160, 200, 240].map(y => <path key={y} d={`M12 ${y}H368`} />)}
                {[32, 80, 128, 176, 224, 272, 320, 368].map(x => <path key={x} d={`M${x} 18V246`} />)}
              </g>
              <path d="M12 218 L48 201 L79 209 L113 163 L145 174 L182 127 L215 142 L249 99 L281 111 L321 61 L368 30 L368 246 L12 246Z" fill="url(#profile-area)" />
              <path d="M12 218 L48 201 L79 209 L113 163 L145 174 L182 127 L215 142 L249 99 L281 111 L321 61 L368 30" stroke="url(#profile-line)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="321" cy="61" r="8" fill="#8069e8" stroke="#ddd5ff" strokeWidth="3" />
            </svg>
          </div>
          <h2 id="profile-search-title" className="profile-hero-title font-display max-w-[19ch] text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-[rgb(var(--foreground))] sm:text-5xl">
            Track a Codeforces profile
          </h2>
          <p className="mt-4 max-w-md text-pretty text-base leading-relaxed text-[rgb(var(--muted-foreground))]">
            Look up rating history, contest results, and problem-solving activity by handle.
          </p>

          <form onSubmit={handleSubmit} aria-busy={isSearching} className="mt-8 max-w-xl">
            <label htmlFor="cf-handle-search" className="mb-2 block text-sm font-semibold text-[rgb(var(--foreground))]">
              Codeforces handle
            </label>
            <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="relative min-w-0">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-[rgb(var(--muted-foreground))]" />
                <input
                  id="cf-handle-search"
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={event => updateQuery(event.target.value)}
                  placeholder="Enter a handle"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  readOnly={isSearching}
                  aria-invalid={searchError && !searchError.backend ? true : undefined}
                  aria-describedby={searchError ? 'profile-search-error' : undefined}
                  className="input-field h-12 pl-11 pr-12 font-mono"
                />
                {query && (
                  <button
                    type="button"
                    disabled={isSearching}
                    aria-label="Clear handle"
                    onClick={() => {
                      updateQuery('');
                      inputRef.current?.focus();
                    }}
                    className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </div>
              <Button type="submit" className="min-h-12" disabled={!handle} loading={isSearching}>
                {isSearching ? 'Searching…' : 'Search'}
              </Button>
            </div>
          </form>
          <button type="button" onClick={() => onNavigate('practice')}
            className="mt-5 text-sm font-semibold text-[rgb(var(--primary))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            Explore the learning path without a profile
          </button>

          {searchError && (
            <p
              id="profile-search-error"
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--muted))] px-3 py-2.5 text-sm text-[rgb(var(--foreground))]"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {searchError.message}
            </p>
          )}

          {preview && !isSearching && (
            <button
              type="button"
              onClick={() => void openProfile(preview.handle, preview)}
              className="mt-4 flex w-full items-center gap-3 rounded-xl border border-[rgb(var(--card-border))] px-3 py-2.5 text-left hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
            >
              <Avatar src={preview.avatar} name={preview.handle} size="sm" />
              <div className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-[rgb(var(--foreground))]">{preview.handle}</span>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[rgb(var(--muted-foreground))]">
                  {preview.rank.toLowerCase() !== 'unrated' && <RankBadge rating={preview.rating} size="sm" showText={false} />}
                  <span className="font-mono">{preview.rank.toLowerCase() !== 'unrated' ? preview.rating.toLocaleString() : 'Unrated'}</span>
                </div>
              </div>
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-[rgb(var(--muted-foreground))]" />
            </button>
          )}

          {recentSearches.length > 0 && (
            <section aria-labelledby="recent-profile-searches" className="mt-7 border-t border-[rgb(var(--card-border))] pt-4">
              <div className="flex items-center justify-between gap-3">
                <h2 id="recent-profile-searches" className="flex items-center gap-2 text-sm font-semibold text-[rgb(var(--foreground))]">
                  <History aria-hidden="true" className="size-4 text-[rgb(var(--muted-foreground))]" />
                  Recent searches
                </h2>
                <Button type="button" variant="ghost" size="sm" onClick={() => setRecentSearches([])}>
                  Clear history
                </Button>
              </div>
              <ul className="mt-2 flex flex-wrap gap-2">
                {recentSearches.map(recentHandle => (
                  <li key={recentHandle} className="flex max-w-full items-center rounded-lg border border-[rgb(var(--card-border))]">
                    <button
                      type="button"
                      disabled={isSearching}
                      onClick={() => void openProfile(recentHandle)}
                      className="min-h-10 min-w-0 truncate rounded-l-lg px-2.5 text-left font-mono text-sm text-[rgb(var(--foreground))] hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50"
                    >
                      {recentHandle}
                    </button>
                    <button
                      type="button"
                      aria-label={'Remove ' + recentHandle + ' from recent searches'}
                      onClick={() => setRecentSearches(current => current.filter(entry => entry !== recentHandle))}
                      className="grid size-10 shrink-0 place-items-center rounded-r-lg text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]"
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>

        <aside aria-labelledby="example-profiles" className="profile-examples min-w-0 self-start rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-6">
          <h2 id="example-profiles" className="text-base font-semibold text-[rgb(var(--foreground))]">Example profiles</h2>
          <ul className="mt-3 grid grid-cols-2 lg:grid-cols-1">
            {EXAMPLE_HANDLES.map(example => (
              <li key={example} className="min-w-0">
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={() => void openProfile(example)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left font-mono text-sm text-[rgb(var(--foreground))] hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))] disabled:opacity-50"
                >
                  <span className="truncate">{example}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-[rgb(var(--muted-foreground))]" />
                </button>
              </li>
            ))}
          </ul>
          <nav aria-label="Codeforces links" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[rgb(var(--card-border))] pt-4 lg:flex-col">
            <a href="https://codeforces.com/problemset" target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-2 text-sm text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
              <Code2 aria-hidden="true" className="size-4" />
              Browse problems
            </a>
            <a href="https://codeforces.com/contests" target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-2 text-sm text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
              <Calendar aria-hidden="true" className="size-4" />
              View contests
            </a>
          </nav>
        </aside>
      </div>
    </div>
    </>
  );
}
