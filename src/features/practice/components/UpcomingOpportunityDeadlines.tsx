import { deadlineDescription, deadlineInstant, deadlineSortValue, isDeadlineUpcoming, opportunityStorageKey } from '@/features/practice/model/opportunityPlanner';
import { useOpportunityPlanner } from '@/features/practice/model/useOpportunityPlanner';
import { localDay } from '@/features/practice/model/trainingStore';
import { revealSection } from '@/features/practice/components/revealPracticeSection';

interface Props { accountId: string | null; handle: string; now: number }

/** Remount the local reader on profile changes before displaying any saved plans. */
export function UpcomingOpportunityDeadlines(props: Props) {
  const storageKey = opportunityStorageKey(props.accountId, props.handle);
  return <Deadlines key={storageKey} storageKey={storageKey} now={props.now} />;
}

function Deadlines({ storageKey, now }: { storageKey: string; now: number }) {
  const { store, error } = useOpportunityPlanner(storageKey);
  const today = localDay(now);
  const upcoming = store.opportunities.filter(item => isDeadlineUpcoming(item, now, today) && !item.steps.includes('submission'))
    .sort((a, b) => deadlineSortValue(a) - deadlineSortValue(b) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  if (error || !upcoming.length) return null;
  return <section aria-labelledby="upcoming-opportunity-title"
    className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <h2 id="upcoming-opportunity-title" className="font-display text-xl font-semibold">Upcoming competition deadlines</h2>
    <ul className="space-y-2" aria-label="Upcoming competition deadlines">
      {upcoming.map(item => <li key={item.id} className="flex flex-wrap items-baseline gap-x-3 text-sm">
        <span className="font-medium">{item.title}</span>
        <span className="text-[rgb(var(--muted-foreground))]">{(deadlineInstant(item) === null ? item.deadline === today
          : localDay(deadlineInstant(item)!) === today) ? 'Today · ' : ''}
          <time dateTime={deadlineInstant(item) === null ? item.deadline : new Date(deadlineInstant(item)!).toISOString()}>{deadlineDescription(item)}</time></span>
      </li>)}
    </ul>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">Dates and times are entered by you. Check the organizer’s deadline and UTC offset.</p>
    <a href="#opportunity-planner-title" onClick={event => revealSection(event, 'opportunity-planner-title')}
      className="inline-flex min-h-11 items-center font-medium text-[rgb(var(--primary))] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
      Open competition planner
    </a>
  </section>;
}
