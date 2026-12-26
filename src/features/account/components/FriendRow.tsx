import { useRef, type KeyboardEvent } from 'react';
import { ChevronDown, ExternalLink, Trash2 } from 'lucide-react';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import { FriendDetails, type FriendStatsState } from '@/features/account/components/FriendDetails';
import { formatRating, type FriendListEntry } from '@/shared/types';

interface FriendRowProps {
  readonly friend: FriendListEntry;
  readonly disabled: boolean;
  readonly expanded: boolean;
  readonly onExpandedChange: (expanded: boolean) => void;
  readonly onRemove: (friend: FriendListEntry) => void;
  readonly onOpenProfile: (friend: FriendListEntry) => void;
  readonly stats: FriendStatsState;
  readonly onLoadStats: () => void;
  readonly onRetryStats: () => void;
  readonly onCancelStats?: () => void;
  readonly statsDisabledReason?: string | null;
}

export function FriendRow({
  friend,
  disabled,
  expanded,
  onExpandedChange,
  onRemove,
  onOpenProfile,
  stats,
  onLoadStats,
  onRetryStats,
  onCancelStats,
  statsDisabledReason = null,
}: FriendRowProps) {
  const resolvedUser = friend.status === 'resolved' ? friend.user : undefined;
  const displayHandle = resolvedUser?.handle ?? friend.handle;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = `friend-details-${friend.handle}`;
  const headingId = `friend-details-heading-${friend.handle}`;

  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.key !== 'Escape' || !expanded) return;
    event.preventDefault();
    event.stopPropagation();
    onExpandedChange(false);
    triggerRef.current?.focus();
  };

  return (
    <li
      className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-xl bg-[rgb(var(--secondary))]/50 p-3 min-w-0 ${resolvedUser ? 'sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]' : 'sm:grid-cols-[auto_minmax(0,1fr)_auto]'}`}
      onKeyDown={handleKeyDown}
    >
      <Avatar
        src={resolvedUser?.avatar}
        name={displayHandle}
        alt={resolvedUser ? `${displayHandle} avatar` : undefined}
        size="md"
        className="col-start-1 row-start-1"
      />
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${expanded ? 'Hide' : 'Show'} details for ${displayHandle}`}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => onExpandedChange(!expanded)}
        className="col-start-2 row-start-1 inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded px-1 text-left font-medium text-[rgb(var(--foreground))] [overflow-wrap:anywhere] transition-colors hover:text-[rgb(var(--primary-action))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--primary-action))]"
      >
        <span>{displayHandle}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <FriendDetails
        friend={friend}
        panelId={panelId}
        headingId={headingId}
        stats={stats}
        onLoadStats={onLoadStats}
        onRetryStats={onRetryStats}
        onCancelStats={onCancelStats}
        statsDisabledReason={statsDisabledReason}
        expanded={expanded}
      />
      {resolvedUser && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="col-start-3 row-start-1 min-h-11 justify-self-end whitespace-nowrap px-2 sm:px-4"
          aria-label={`Open tracker profile for ${displayHandle}`}
          onClick={() => onOpenProfile(friend)}
          leftIcon={<ExternalLink className="w-4 h-4" />}
        >
          <span className="sr-only sm:not-sr-only">Open profile</span>
        </Button>
      )}
      <div className="col-start-2 row-start-2 min-w-0">
        {resolvedUser ? (
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline" size="md">{resolvedUser.rank}</Badge>
            <Badge variant="info" size="md" className="tabular-nums">{formatRating(resolvedUser.rating)}</Badge>
          </div>
        ) : (
          !expanded && (
            <p className="text-sm text-[rgb(var(--muted-foreground))]">Profile unavailable on Codeforces</p>
          )
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={`col-start-3 row-start-2 min-h-11 justify-self-end whitespace-nowrap px-2 sm:px-4 border-[rgb(var(--destructive))] text-[rgb(var(--destructive-text))] hover:border-[rgb(var(--destructive))] hover:bg-[rgb(var(--destructive))]/10 ${resolvedUser ? 'sm:col-start-4 sm:row-start-1' : 'sm:row-start-1'}`}
        aria-label={`Remove ${displayHandle}`}
        disabled={disabled}
        onClick={() => onRemove(friend)}
        leftIcon={<Trash2 className="w-4 h-4" />}
      >
        <span className="sr-only sm:not-sr-only">Remove</span>
      </Button>
    </li>
  );
}
