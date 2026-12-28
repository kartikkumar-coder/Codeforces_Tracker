import { describe, expect, it } from 'vitest';
import { nextMondayTarget } from '@/features/notifications/nextReminder';

describe('weekly reminder target preview', () => {
  it('converts non-hour offsets and rolls to the following Monday after the target', () => {
    expect(nextMondayTarget(Date.parse('2026-12-27T12:00:00Z'), 'Asia/Kolkata', 18))
      .toBe(Date.parse('2026-12-28T12:30:00Z'));
    expect(nextMondayTarget(Date.parse('2026-12-28T13:00:00Z'), 'Asia/Kolkata', 18))
      .toBe(Date.parse('2027-01-04T12:30:00Z'));
  });

  it('uses the offset at the target across daylight saving and rejects invalid zones', () => {
    expect(nextMondayTarget(Date.parse('2026-03-08T12:00:00Z'), 'America/New_York', 19))
      .toBe(Date.parse('2026-03-09T23:00:00Z'));
    expect(nextMondayTarget(Date.now(), 'Not/AZone', 18)).toBeNull();
    expect(nextMondayTarget(Date.now(), 'UTC', 24)).toBeNull();
  });
});
