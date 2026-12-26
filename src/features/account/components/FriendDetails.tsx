import { AlertCircle, BarChart3, RefreshCw, X } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import {
  formatDate,
  formatRating,
  formatTimeAgo,
  type BackendUserStatsResponse,
  type CFUser,
  type FriendListEntry,
} from '@/shared/types';

export interface FriendStatsState {
  readonly status: 'idle' | 'loading' | 'loaded' | 'error';
  readonly data?: BackendUserStatsResponse;
  readonly error?: string;
}

interface FriendDetailsProps {
  readonly friend: FriendListEntry;
  readonly panelId: string;
  readonly headingId: string;
  readonly stats: FriendStatsState;
  readonly onLoadStats: () => void;
  readonly onRetryStats: () => void;
  readonly statsDisabledReason?: string | null;
  readonly onCancelStats?: () => void;
  readonly expanded?: boolean;
}

interface ProfileField {
  readonly label: string;
  readonly value: string;
}

interface CountEntry {
  readonly name: string;
  readonly count: number;
}

const NOT_PROVIDED = 'Not provided';

function profileFields(user: CFUser): readonly ProfileField[] {
  return [
    { label: 'Rank', value: user.rank },
    { label: 'Max rank', value: user.maxRank },
    { label: 'Rating', value: formatRating(user.rating) },
    { label: 'Max rating', value: formatRating(user.maxRating) },
    { label: 'Contribution', value: user.contribution > 0 ? `+${user.contribution}` : String(user.contribution) },
    { label: 'Country', value: user.country ?? NOT_PROVIDED },
    { label: 'City', value: user.city ?? NOT_PROVIDED },
    { label: 'Organization', value: user.organization ?? NOT_PROVIDED },
    {
      label: 'Last online on Codeforces',
      value: user.lastOnlineTimeSeconds > 0 ? formatTimeAgo(user.lastOnlineTimeSeconds) : 'Unknown',
    },
    {
      label: 'Registered',
      value: user.registrationTimeSeconds > 0 ? formatDate(user.registrationTimeSeconds) : 'Unknown',
    },
    { label: 'Codeforces friend count', value: `Friend of ${user.friendOfCount} users` },
  ];
}

function countEntries(entries: ReadonlyArray<readonly [string, number]>): readonly CountEntry[] {
  return entries.map(([name, count]) => ({ name, count }));
}

export function FriendDetails({
  friend,
  panelId,
  headingId,
  stats,
  onLoadStats,
  onRetryStats,
  statsDisabledReason = null,
  onCancelStats,
  expanded = true,
}: FriendDetailsProps) {
  const user = friend.status === 'resolved' ? friend.user : undefined;
  const displayHandle = user?.handle ?? friend.handle;
  const reasonId = `${panelId}-stats-reason`;
  const topTags = stats.data ? countEntries(stats.data.stats.top_tags) : [];
  const languages = stats.data ? countEntries(stats.data.stats.languages) : [];

  return (
    <section
      id={panelId}
      role="region"
      aria-labelledby={headingId}
      hidden={!expanded}
      className="col-span-full row-start-3 rounded-xl bg-[rgb(var(--card))]/60 p-4"
    >
      {expanded && (
        <div className="space-y-4">
          <h4 id={headingId} className="text-lg font-semibold text-[rgb(var(--foreground))]">
            {displayHandle}
          </h4>

          {user ? (
            <>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {profileFields(user).map(field => (
                  <div key={field.label} className="contents">
                    <dt className="text-base sm:text-sm text-[rgb(var(--muted-foreground))]">{field.label}</dt>
                    <dd className="text-base sm:text-sm font-medium text-[rgb(var(--foreground))] tabular-nums">{field.value}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={`https://codeforces.com/profile/${displayHandle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${displayHandle} on Codeforces`}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border-2 border-[rgb(var(--outline-border))] px-6 text-base font-semibold text-[rgb(var(--foreground))] transition-all duration-300 hover:border-[rgb(var(--primary))]/60 hover:bg-[rgb(var(--primary))]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--primary-action))]"
                >
                  Codeforces
                </a>
              </div>
            </>
          ) : (
            <div className="space-y-1">
              <p className="text-sm font-medium text-[rgb(var(--foreground))]">Profile unavailable on Codeforces</p>
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                This handle no longer resolves on Codeforces. You can still remove it from your list.
              </p>
            </div>
          )}

          {user && (
            <div className="space-y-3 border-t border-[rgb(var(--card-border))]/60 pt-4">
              {stats.status === 'idle' && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  aria-label="Load tracker statistics"
                  aria-describedby={statsDisabledReason ? reasonId : undefined}
                  disabled={statsDisabledReason !== null}
                  onClick={onLoadStats}
                  leftIcon={<BarChart3 className="w-4 h-4" />}
                >
                  Load tracker statistics
                </Button>
              )}

              {stats.status === 'loading' && (
                <>
                  <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">
                    Loading tracker statistics...
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      aria-label="Load tracker statistics"
                      disabled
                    >
                      Load tracker statistics
                    </Button>
                    {onCancelStats && (
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        aria-label={`Cancel statistics loading for ${displayHandle}`}
                        onClick={onCancelStats}
                        leftIcon={<X className="w-4 h-4" />}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </>
              )}

              {stats.status === 'error' && (
                <>
                  <p role="alert" className="flex items-start gap-2 text-sm text-[rgb(var(--destructive-text))]">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    {stats.error ?? 'Could not load tracker statistics.'}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    aria-label="Retry tracker statistics"
                    aria-describedby={statsDisabledReason ? reasonId : undefined}
                    disabled={statsDisabledReason !== null}
                    onClick={onRetryStats}
                    leftIcon={<RefreshCw className="w-4 h-4" />}
                  >
                    Retry
                  </Button>
                </>
              )}

              {stats.status === 'loaded' && stats.data && (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  <div className="contents">
                    <dt className="text-base sm:text-sm text-[rgb(var(--muted-foreground))]">Problems solved</dt>
                    <dd className="text-base sm:text-sm font-medium text-[rgb(var(--foreground))] tabular-nums">
                      {stats.data.stats.problems_solved}
                    </dd>
                  </div>
                  <div className="contents">
                    <dt className="text-base sm:text-sm text-[rgb(var(--muted-foreground))]">Problems attempted</dt>
                    <dd className="text-base sm:text-sm font-medium text-[rgb(var(--foreground))] tabular-nums">
                      {stats.data.stats.problems_attempted}
                    </dd>
                  </div>
                  <div className="contents">
                    <dt className="text-base sm:text-sm text-[rgb(var(--muted-foreground))]">Submissions</dt>
                    <dd className="text-base sm:text-sm font-medium text-[rgb(var(--foreground))] tabular-nums">
                      {stats.data.stats.total_submissions}
                    </dd>
                  </div>
                  <div className="contents">
                    <dt className="text-base sm:text-sm text-[rgb(var(--muted-foreground))]">Top tags</dt>
                    <dd className="flex flex-wrap gap-x-3 gap-y-1 text-base sm:text-sm font-medium text-[rgb(var(--foreground))]">
                      {topTags.length === 0 ? (
                        'None reported'
                      ) : (
                        topTags.map(entry => (
                          <span key={entry.name} className="inline-flex items-baseline gap-1">
                            <span>{entry.name}</span>
                            <span className="tabular-nums text-base sm:text-sm text-[rgb(var(--muted-foreground))]">{entry.count}</span>
                          </span>
                        ))
                      )}
                    </dd>
                  </div>
                  <div className="contents">
                    <dt className="text-base sm:text-sm text-[rgb(var(--muted-foreground))]">Languages</dt>
                    <dd className="flex flex-wrap gap-x-3 gap-y-1 text-base sm:text-sm font-medium text-[rgb(var(--foreground))]">
                      {languages.length === 0 ? (
                        'None reported'
                      ) : (
                        languages.map(entry => (
                          <span key={entry.name} className="inline-flex items-baseline gap-1">
                            <span>{entry.name}</span>
                            <span className="tabular-nums text-base sm:text-sm text-[rgb(var(--muted-foreground))]">{entry.count}</span>
                          </span>
                        ))
                      )}
                    </dd>
                  </div>
                </dl>
              )}

              {statsDisabledReason && (
                <p id={reasonId} className="text-sm text-[rgb(var(--warning-text))]">
                  {statsDisabledReason}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
