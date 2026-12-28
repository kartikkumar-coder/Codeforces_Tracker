import { deadlineInstant, opportunityUrl, validDeadlineDetails, type Opportunity } from '@/features/practice/model/opportunityPlanner';

type CalendarOpportunity = Pick<Opportunity, 'id' | 'title' | 'url' | 'deadline' | 'deadlineTime' | 'deadlineUtcOffset'>;
const encoder = new TextEncoder();

/** Escape iCalendar TEXT values so user input cannot introduce calendar properties. */
export function escapeCalendarText(value: string): string {
  const clean = Array.from(value.replace(/\r\n|\r/g, '\n'), character => {
    const code = character.codePointAt(0)!;
    return (code < 32 && character !== '\n') || code === 127 ? ' ' : character;
  }).join('');
  return clean
    .replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

/** Fold at 75 UTF-8 octets, without splitting a Unicode code point. */
export function foldCalendarLine(line: string): string {
  let result = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) { result += '\r\n '; bytes = 1; }
    result += character;
    bytes += size;
  }
  return result;
}

/** Export an exact UTC instant when supplied, otherwise an all-day date. */
export async function buildOpportunityCalendar(item: CalendarOpportunity, now = Date.now()): Promise<string> {
  const url = opportunityUrl(item.url);
  if (!item.id || item.id.length > 100 || !item.title.trim() || item.title.length > 120 || !url
    || !item.deadline || !validDeadlineDetails(item.deadline, item.deadlineTime, item.deadlineUtcOffset)
    || Boolean(item.deadlineTime) !== Boolean(item.deadlineUtcOffset)) throw new Error('Invalid deadline or opportunity.');
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  if (!/^\d{8}T\d{6}Z$/.test(stamp) || !globalThis.crypto?.subtle) throw new Error('Calendar export is unavailable.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode('cf-tracker-opportunity-v1\0' + item.id));
  const uid = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const instant = deadlineInstant(item);
  const start = instant === null ? [`DTSTART;VALUE=DATE:${item.deadline.replace(/-/g, '')}`, 'DURATION:P1D']
    : [`DTSTART:${new Date(instant).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`];
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CF Tracker//Opportunity deadlines//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${uid}@cf-tracker.invalid`, `DTSTAMP:${stamp}`,
    ...start,
    `SUMMARY:${escapeCalendarText('Deadline: ' + item.title)}`,
    `DESCRIPTION:${escapeCalendarText(instant === null ? 'Date only. Confirm the exact deadline and time zone with the organizer.'
      : 'Organizer deadline entered with UTC' + item.deadlineUtcOffset + '. Confirm details with the organizer.')}`,
    `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(foldCalendarLine).join('\r\n') + '\r\n';
}
