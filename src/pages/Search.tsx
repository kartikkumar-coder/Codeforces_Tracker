import { useState, useEffect, useRef, useCallback, type FormEvent, type FocusEvent } from 'react';
import { Search, User, Trophy, TrendingUp, Award, Calendar, ExternalLink, Loader2, X, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { RankBadge } from '@/components/RankBadge';
import { useDebounce } from '@/hooks/useDebounce';
import { cfApi } from '@/lib/api';
import { toApiError } from '@/lib/apiError';
import type { CFUser } from '@/types';
import { motion } from 'framer-motion';
import { StaggerContainer } from '@/components/Stagger';

type SearchOutcome =
  | { status: 'found'; user: CFUser }
  | { status: 'not-found' }
  | { status: 'backend-unavailable'; message: string }
  | { status: 'error'; message: string };

interface SearchPageProps {
  onUserFound: (handle: string) => void | Promise<void>;
  onNavigate: (page: string) => void;
  onBackendUnavailable?: (handle: string) => void;
}

const MAX_RECENT_SEARCHES = 5;

export function SearchPage({
  onUserFound,
  onNavigate,
  onBackendUnavailable,
}: SearchPageProps) {
  const [query, setQuery] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const handle = params.get('handle');
      if (handle) return handle;
    }
    return '';
  });
  const [results, setResults] = useState<CFUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<{ message: string; backend: boolean } | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem('cf-recent-searches');
      if (!stored) return [];
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((entry): entry is string => typeof entry === 'string');
    } catch {
      return [];
    }
  });
  const [showRecent, setShowRecent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchAreaRef = useRef<HTMLDivElement>(null);
  const debouncedQuery = useDebounce(query, 300);
  const previewIdRef = useRef(0);
  const commitIdRef = useRef(0);

  const requestUser = useCallback(async (handle: string): Promise<SearchOutcome> => {
    try {
      const user = await cfApi.getUserInfo(handle);
      return { status: 'found', user };
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.kind === 'not-found') return { status: 'not-found' };
      if (apiError.kind === 'unreachable') {
        return { status: 'backend-unavailable', message: apiError.message };
      }
      return { status: 'error', message: apiError.message };
    }
  }, []);

  const rememberRecent = useCallback((handle: string) => {
    setRecentSearches(current => {
      if (current.includes(handle)) return current;
      return [handle, ...current].slice(0, MAX_RECENT_SEARCHES);
    });
  }, []);

  const commitUser = useCallback(async (handle: string) => {
    await onUserFound(handle);
    onNavigate('overview');
  }, [onUserFound, onNavigate]);

  const searchUsers = useCallback(async (searchQuery: string) => {
    const commitId = ++commitIdRef.current;
    previewIdRef.current += 1;
    setIsSearching(true);
    setSearchError(null);
    try {
      const outcome = await requestUser(searchQuery);
      if (commitId !== commitIdRef.current) return;
      if (outcome.status === 'found') {
        setResults([outcome.user]);
        rememberRecent(outcome.user.handle);
        await commitUser(outcome.user.handle);
      } else if (outcome.status === 'not-found') {
        setResults([]);
        setSearchError({ message: 'User not found. Check the handle.', backend: false });
      } else if (outcome.status === 'backend-unavailable') {
        setResults([]);
        setSearchError({ message: outcome.message, backend: true });
        onBackendUnavailable?.(searchQuery);
      } else {
        setResults([]);
        setSearchError({ message: outcome.message, backend: false });
      }
    } finally {
      if (commitId === commitIdRef.current) setIsSearching(false);
    }
  }, [requestUser, commitUser, rememberRecent, onBackendUnavailable]);

  useEffect(() => {
    const handle = debouncedQuery.trim();
    if (handle.length < 2) return;

    const previewId = ++previewIdRef.current;
    let cancelled = false;

    void (async () => {
      const outcome = await requestUser(handle);
      if (cancelled || previewId !== previewIdRef.current) return;
      if (outcome.status === 'found') {
        setResults([outcome.user]);
        setSearchError(null);
      } else {
        setResults([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, requestUser]);

  useEffect(() => {
    localStorage.setItem('cf-recent-searches', JSON.stringify(recentSearches));
  }, [recentSearches]);

  const visibleError = searchError;

  const handleSelectUser = (user: CFUser) => {
    rememberRecent(user.handle);
    setQuery('');
    setResults([]);
    setShowRecent(false);
    void commitUser(user.handle);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const handle = query.trim();
    if (!handle) return;
    void searchUsers(handle);
  };

  const handleClearRecent = () => {
    setRecentSearches([]);
  };

  const handleRemoveRecent = (handle: string) => {
    setRecentSearches(current => current.filter(entry => entry !== handle));
  };

  const handleInputBlur = (e: FocusEvent<HTMLInputElement>) => {
    const nextFocus = e.relatedTarget as Node | null;
    if (nextFocus && searchAreaRef.current?.contains(nextFocus)) return;
    setShowRecent(false);
  };

  return (
    <div className="relative max-w-3xl mx-auto space-y-6">
      {/* Hero Section */}
      <motion.div
        className="relative z-10 text-center py-12 sm:py-16"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 100, damping: 15, duration: 0.8 }}
      >
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[rgb(var(--foreground))] text-balance animate-in stagger-1 duration-700">
          Track a Codeforces profile
        </h1>

        <p className="mt-4 text-lg text-[rgb(var(--muted-foreground))] max-w-xl mx-auto animate-in stagger-1 duration-700 delay-100">
          Enter a handle to see rating history, problem solving and activity.
        </p>
      </motion.div>

      <StaggerContainer staggerDelay={80} className="relative z-10">
        <Card padding="lg" className="relative">
        <form onSubmit={handleSubmit} className="relative">
          <div ref={searchAreaRef} className="relative">
            <div className="relative">
              <label
                htmlFor="cf-handle-search"
                className="block text-sm font-medium text-[rgb(var(--muted-foreground))] mb-2"
              >
                Codeforces handle
              </label>
              <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[rgb(var(--muted-foreground))]" />
              <input
                id="cf-handle-search"
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const value = e.target.value;
                  setQuery(value);
                  setShowRecent(true);
                  if (value.trim().length < 2) {
                    setResults([]);
                  }
                  setSearchError(null);
                }}
                onFocus={() => setShowRecent(true)}
                onBlur={handleInputBlur}
                placeholder="Enter Codeforces handle..."
                aria-label="Codeforces handle"
                className="input-field pl-12 pr-32 text-lg py-4"
                autoFocus
              />
              {query && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-16 top-1/2 -translate-y-1/2"
                  aria-label="Clear handle"
                  onClick={() => { setQuery(''); setResults([]); setSearchError(null); inputRef.current?.focus(); }}
                >
                  <X className="w-4 h-4" />
                </Button>
              )}
              <Button
                type="submit"
                size="sm"
                className="absolute right-2 top-1/2 -translate-y-1/2"
                aria-label="Search"
                disabled={!query.trim() || isSearching}
              >
                {isSearching ? (
                  <Loader2 className="w-6 h-6 animate-spin text-primary-400" />
                ) : (
                  <Search className="w-6 h-6 text-primary-400" />
                )}
              </Button>
              </div>
            </div>

            {showRecent && (recentSearches.length > 0 || results.length > 0 || visibleError) && (
              <div className="absolute top-full left-0 right-0 mt-2 glass-strong rounded-xl shadow-2xl border border-[rgb(var(--card-border))] overflow-hidden z-50 animate-in slide-up">
                {visibleError && (
                  <div className="p-3 border-b border-[rgb(var(--card-border))]">
                    <p role="alert" className={`text-sm font-medium mb-2 flex items-center gap-2 ${visibleError.backend ? 'text-[rgb(var(--warning))]' : 'text-destructive'}`}>
                      <AlertCircle className="w-4 h-4" />
                      {visibleError.message}
                    </p>
                  </div>
                )}
                {results.length > 0 && (
                  <div className="p-3 border-b border-[rgb(var(--card-border))]">
                    <p className="text-sm font-medium text-[rgb(var(--muted-foreground))] mb-2">Results</p>
                    {results.map(user => (
                      <button
                        key={user.handle}
                        type="button"
                        onClick={() => handleSelectUser(user)}
                        className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-[rgb(var(--muted))] transition-colors"
                      >
                        <Avatar src={user.avatar} name={user.handle} size="sm" />
                        <div className="flex-1 text-left min-w-0">
                          <p className="font-medium text-[rgb(var(--foreground))] truncate">{user.handle}</p>
                          <div className="flex items-center gap-2">
                            <RankBadge rating={user.rating} size="sm" showText={false} />
                            <span className="text-xs text-[rgb(var(--muted-foreground))] font-mono">{user.rating.toLocaleString()}</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {recentSearches.length > 0 && (
                  <div className="p-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-medium text-[rgb(var(--muted-foreground))]">Recent Searches</p>
                      <Button type="button" variant="ghost" size="sm" onClick={handleClearRecent} className="text-destructive hover:text-destructive">
                        Clear
                      </Button>
                    </div>
                    {recentSearches.map(handle => (
                      <div
                        key={handle}
                        className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-[rgb(var(--muted))] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setQuery(handle);
                            setShowRecent(false);
                            void searchUsers(handle);
                          }}
                          className="flex-1 flex items-center gap-3 text-left min-w-0"
                        >
                          <User className="w-4 h-4 text-[rgb(var(--muted-foreground))]" />
                          <span className="font-mono text-[rgb(var(--foreground))]">{handle}</span>
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="p-1 text-destructive hover:text-destructive"
                          aria-label={`Remove ${handle} from recent searches`}
                          onClick={() => handleRemoveRecent(handle)}
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </form>
      </Card>

        {recentSearches.length > 0 && !query && (
          <StaggerContainer staggerDelay={60}>
            <Card padding="lg">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Recent Searches</CardTitle>
                <Button type="button" variant="ghost" size="sm" onClick={handleClearRecent} className="text-destructive hover:text-destructive">
                  Clear All
                </Button>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map(handle => (
                    <Button
                      key={handle}
                      variant="outline"
                      size="sm"
                      onClick={() => { setQuery(handle); inputRef.current?.focus(); }}
                      className="gap-2"
                    >
                      <User className="w-4 h-4" />
                      {handle}
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </StaggerContainer>
        )}

        <StaggerContainer staggerDelay={50}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Trophy, label: 'Top Rated', handles: ['tourist', 'Benq', 'jiangly', 'Um_nik', 'ecnerwala'] },
              { icon: TrendingUp, label: 'Rising Stars', handles: ['Ormlis', 'kzyKT', 'cqw', 'luanmenglei', 'Mikasa'] },
              { icon: Award, label: 'Legends', handles: ['Petr', 'ACRush', 'Egorku', 'dario2994', 'scott_wu'] },
            ].map(category => (
              <Card
                key={category.label}
                padding="lg"
                role="button"
                tabIndex={0}
                className="cursor-pointer hover:border-primary-500/30 transition-colors"
                onClick={() => void searchUsers(category.handles[0])}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void searchUsers(category.handles[0]);
                  }
                }}
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-primary-500/10 flex items-center justify-center">
                    <category.icon className="w-5 h-5 text-primary-400" />
                  </div>
                  <div>
                    <p className="font-medium text-[rgb(var(--foreground))]">{category.label}</p>
                    <p className="text-sm text-[rgb(var(--muted-foreground))]">{category.handles.length} users</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {category.handles.map(handle => (
                    <Badge key={handle} variant="outline" size="sm" className="font-mono hover:bg-primary-500/10 hover:border-primary-500/30 transition-colors">
                      {handle}
                    </Badge>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </StaggerContainer>

        <motion.div
          className="relative z-10"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6, duration: 0.4 }}
        >
          <Card padding="lg" className="text-center">
        <ExternalLink className="w-12 h-12 mx-auto mb-4 text-[rgb(var(--muted-foreground))] opacity-50" />
        <h3 className="text-lg font-semibold text-[rgb(var(--foreground))] mb-2">Can't find a user?</h3>
        <p className="text-[rgb(var(--muted-foreground))] mb-4 max-w-md mx-auto">
          Make sure the handle is spelled correctly. Handles are case-insensitive on Codeforces.
        </p>
        <div className="flex items-center justify-center gap-4">
          <Button variant="outline" onClick={() => window.open('https://codeforces.com/problemset', '_blank')}>
            <Trophy className="w-4 h-4 mr-2" />
            Browse Problems
          </Button>
          <Button variant="outline" onClick={() => window.open('https://codeforces.com/contests', '_blank')}>
            <Calendar className="w-4 h-4 mr-2" />
            View Contests
          </Button>
        </div>
      </Card>
        </motion.div>
      </StaggerContainer>
    </div>
  );
}
