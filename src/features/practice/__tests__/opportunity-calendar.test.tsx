import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/testing/setup';
import { waitFor } from '@testing-library/react';
import { OpportunityPlanner } from '@/features/practice/components/OpportunityPlanner';
import * as calendar from '@/features/practice/model/opportunityCalendar';
import { createOpportunity, opportunityStorageKey } from '@/features/practice/model/opportunityPlanner';

const item = createOpportunity('private-identifier', 'Example contest', 'https://devpost.com/hackathons/example', '2028-02-29')!;
const key = opportunityStorageKey('private-account', 'Learner');
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(name => storage.get(name) ?? null);
  Object.defineProperty(window.crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
});
afterEach(() => {
  Reflect.deleteProperty(window.crypto, 'subtle');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('opportunity calendar', () => {
  it('exports an all-day leap date with a stable opaque UID and UTC timestamp', async () => {
    const first = await calendar.buildOpportunityCalendar(item, Date.UTC(2026, 0, 2, 3, 4, 5));
    const second = await calendar.buildOpportunityCalendar({ ...item, deadline: '2028-03-01' }, Date.UTC(2026, 0, 3));
    expect(first).toContain('DTSTART;VALUE=DATE:20280229\r\nDURATION:P1D\r\n');
    expect(first).toContain('DTSTAMP:20260102T030405Z\r\n');
    const unfold = (text: string) => text.replace(/\r\n[ \t]/g, '');
    expect(unfold(first).match(/UID:([^\r]+)/)?.[1]).toMatch(/^[a-f0-9]{64}@cf-tracker\.invalid$/);
    expect(unfold(first).match(/UID:([^\r]+)/)?.[1]).toBe(unfold(second).match(/UID:([^\r]+)/)?.[1]);
    expect(first).not.toContain(item.id);
    expect(first).not.toContain('private-account');
    expect(first).not.toContain('VALARM');
    expect(first.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('escapes injected properties and folds UTF-8 without splitting code points', async () => {
    const title = '🌟é'.repeat(25) + ',;\\\r\nBEGIN:VEVENT';
    const output = await calendar.buildOpportunityCalendar({ ...item, title });
    const encoder = new TextEncoder();
    for (const line of output.split('\r\n')) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = output.replace(/\r\n[ \t]/g, '');
    expect(unfolded.match(/\r\nBEGIN:VEVENT\r\n/g)).toHaveLength(1);
    expect(unfolded).toContain('\\,\\;\\\\\\nBEGIN:VEVENT');
    expect(unfolded).toContain('URL:https://devpost.com/hackathons/example');
    await expect(calendar.buildOpportunityCalendar({ ...item, url: 'https://devpost.com/\r\nBEGIN:VEVENT' })).rejects.toThrow();
  });

  it('rejects absent and invalid dates and accepts the last supported date', async () => {
    for (const deadline of ['', '2027-02-29', '2028-13-01']) {
      await expect(calendar.buildOpportunityCalendar({ ...item, deadline })).rejects.toThrow();
    }
    expect(await calendar.buildOpportunityCalendar({ ...item, deadline: '9999-12-31' }))
      .toContain('DTSTART;VALUE=DATE:99991231\r\nDURATION:P1D');
  });

  it('exports exact organizer times in UTC across midnight and rejects incomplete offsets', async () => {
    const output = await calendar.buildOpportunityCalendar({ ...item, deadline: '2028-03-01', deadlineTime: '00:15', deadlineUtcOffset: '+05:30' });
    expect(output).toContain('DTSTART:20280229T184500Z\r\n');
    expect(output).not.toContain('DTSTART;VALUE=DATE');
    expect(output).not.toContain('DURATION:P1D');
    const nextDay = await calendar.buildOpportunityCalendar({ ...item, deadline: '2028-02-29', deadlineTime: '23:30', deadlineUtcOffset: '-08:00' });
    expect(nextDay).toContain('DTSTART:20280301T073000Z\r\n');
    await expect(calendar.buildOpportunityCalendar({ ...item, deadlineTime: '12:00' })).rejects.toThrow();
    await expect(calendar.buildOpportunityCalendar({ ...item, deadlineTime: '12:00', deadlineUtcOffset: '+14:30' })).rejects.toThrow();
  });
});

describe('calendar download workflow', () => {
  it('offers an explicit local download only for saved dates', async () => {
    storage.set(key, JSON.stringify({ version: 1, opportunities: [item, { ...item, id: 'two', url: 'https://devpost.com/two', deadline: '' }] }));
    const create = vi.fn((_blob: Blob) => 'blob:fixture');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }));
    let filename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
    render(<OpportunityPlanner accountId="private-account" handle="Learner" />);
    expect(screen.getAllByRole('button', { name: /Download deadline for/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Download deadline for Example contest/ }));
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(filename).toBe('cf-tracker-deadline-2028-02-29.ics');
    expect(screen.getByRole('status')).toHaveTextContent('Calendar file prepared');
    expect(storage.get(key)).toContain(item.id);
  });

  it('does not download an old profile’s file after a switch', async () => {
    storage.set(key, JSON.stringify({ version: 1, opportunities: [item] }));
    let resolve!: (value: string) => void;
    vi.spyOn(calendar, 'buildOpportunityCalendar').mockReturnValue(new Promise(r => { resolve = r; }));
    const create = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create }));
    const view = render(<OpportunityPlanner accountId="private-account" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: /Download deadline for Example contest/ }));
    view.rerender(<OpportunityPlanner accountId="other-account" handle="Learner" />);
    await act(async () => resolve('calendar'));
    expect(create).not.toHaveBeenCalled();
  });

  it('does not export a deadline edited in another tab during preparation', async () => {
    storage.set(key, JSON.stringify({ version: 1, opportunities: [item] }));
    let resolve!: (value: string) => void;
    vi.spyOn(calendar, 'buildOpportunityCalendar').mockReturnValue(new Promise(r => { resolve = r; }));
    const create = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create }));
    render(<OpportunityPlanner accountId="private-account" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: /Download deadline for Example contest/ }));
    storage.set(key, JSON.stringify({ version: 1, opportunities: [{ ...item, deadline: '2028-03-01', revision: 1 }] }));
    await act(async () => resolve('calendar'));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('opportunity changed');
  });

  it('does not export a stale exact time when another tab changes the offset', async () => {
    const timed = { ...item, deadlineTime: '00:15', deadlineUtcOffset: '+05:30' };
    storage.set(key, JSON.stringify({ version: 1, opportunities: [timed] }));
    let resolve!: (value: string) => void;
    vi.spyOn(calendar, 'buildOpportunityCalendar').mockReturnValue(new Promise(r => { resolve = r; }));
    const create = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create }));
    render(<OpportunityPlanner accountId="private-account" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: /Download deadline for Example contest/ }));
    storage.set(key, JSON.stringify({ version: 1, opportunities: [{ ...timed, deadlineUtcOffset: '+04:00' }] }));
    await act(async () => resolve('calendar'));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('opportunity changed');
  });

  it('reports export failures without changing the saved plan', async () => {
    const original = JSON.stringify({ version: 1, opportunities: [item] });
    storage.set(key, original);
    vi.spyOn(calendar, 'buildOpportunityCalendar').mockRejectedValue(new Error('unavailable'));
    render(<OpportunityPlanner accountId="private-account" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: /Download deadline for Example contest/ }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('could not be prepared'));
    expect(storage.get(key)).toBe(original);
  });
});
