import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@/testing/setup';
import { OpportunityPlanner } from '@/features/practice/components/OpportunityPlanner';
import { createOpportunity, deadlineInstant, emptyOpportunityStore, formatPrizeAmount, opportunityStorageKey, opportunityUrl,
  parseOpportunityStore, parsePrizeAmount, validDeadline, validDeadlineDetails } from '@/features/practice/model/opportunityPlanner';

const url = 'https://devpost.com/hackathons/example';
const key = opportunityStorageKey('account-a', 'Learner');
const storage = new Map<string, string>();
const item = () => createOpportunity('one', 'Example hackathon', url, '2028-02-29')!;

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => storage.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, value) => { storage.set(k, value); });
});
afterEach(() => { vi.restoreAllMocks(); });

function add() {
  fireEvent.click(screen.getByRole('button', { name: 'Add an opportunity' }));
  fireEvent.change(screen.getByLabelText('Competition name'), { target: { value: 'Example hackathon' } });
  fireEvent.change(screen.getByLabelText('Official competition link'), { target: { value: url } });
  fireEvent.change(screen.getByLabelText('Deadline date (optional)'), { target: { value: '2028-02-29' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
}

describe('opportunity planner model', () => {
  it('accepts only HTTPS organizer hosts with no credentials or custom ports', () => {
    expect(opportunityUrl('https://rounds.codeforces.com/example')).toBe('https://rounds.codeforces.com/example');
    for (const link of ['http://devpost.com/a', 'https://devpost.com.evil.test/a', 'https://devpost.com@evil.test/a',
      'https://user@devpost.com/a', 'https://devpost.com:444/a', 'javascript:alert(1)', 'https://devpost.com/a\nb']) {
      expect(opportunityUrl(link)).toBeNull();
    }
  });

  it('validates real dates and exact positive amounts without rounding', () => {
    expect(validDeadline('')).toBe(true);
    expect(validDeadline('2028-02-29')).toBe(true);
    expect(validDeadline('2027-02-29')).toBe(false);
    expect(validDeadline('2028-13-01')).toBe(false);
    expect(parsePrizeAmount('12.3')).toBe(1230);
    expect(formatPrizeAmount(1230)).toBe('12.30');
    for (const amount of ['0', '-1', '1.001', '1e3', '01', '1000000000']) expect(parsePrizeAmount(amount)).toBeNull();
  });

  it('rejects malformed, duplicate and inconsistent saved records', () => {
    expect(parseOpportunityStore({ version: 1, opportunities: [item()] })).not.toBeNull();
    expect(parseOpportunityStore({ version: 1, opportunities: [item(), { ...item(), id: 'two' }] })).toBeNull();
    expect(parseOpportunityStore({ version: 1, opportunities: [{ ...item(), receipt: { currency: 'USD', minorUnits: 100 } }] })).toBeNull();
    expect(parseOpportunityStore({ version: 1, opportunities: [{ ...item(), steps: ['rules', 'rules'] }] })).toBeNull();
    expect(createOpportunity('one', ' ', url, '')).toBeNull();
    expect(createOpportunity('one', 'Contest', url, '', 'unknown')).toBeNull();
    expect(parseOpportunityStore({ version: 1, opportunities: [{ ...item(), topicId: undefined }] })).not.toBeNull();
    expect(opportunityStorageKey(null, 'Learner')).not.toBe(key);
    expect(opportunityStorageKey('account-a', 'LEARNER')).toBe(key);
  });

  it('validates explicit offsets and preserves date-only legacy plans', () => {
    expect(validDeadlineDetails('2028-03-01', '00:15', '+05:30')).toBe(true);
    for (const [date, time, offset] of [['', '00:15', '+05:30'], ['2028-03-01', '24:00', '+00:00'],
      ['2028-03-01', '12:00', ''], ['2028-03-01', '', '+05:30'], ['2028-03-01', '12:00', '+14:01'],
      ['2028-03-01', '12:00', '-00:00'], ['9999-12-31', '23:59', '-14:00']]) {
      expect(validDeadlineDetails(date!, time!, offset!)).toBe(false);
    }
    const timed = createOpportunity('timed', 'Timed', url, '2028-03-01', null, '00:15', '+05:30')!;
    expect(deadlineInstant(timed)).toBe(Date.UTC(2028, 1, 29, 18, 45));
    expect(parseOpportunityStore({ version: 1, opportunities: [item()] })).not.toBeNull();
    expect(parseOpportunityStore({ version: 1, opportunities: [{ ...timed, deadlineUtcOffset: undefined }] })).toBeNull();
  });
});

describe('opportunity planner workflow', () => {
  it('requires a complete explicit offset and can return to a date-only plan', () => {
    render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add an opportunity' }));
    fireEvent.change(screen.getByLabelText('Competition name'), { target: { value: 'Timed' } });
    fireEvent.change(screen.getByLabelText('Official competition link'), { target: { value: url } });
    fireEvent.change(screen.getByLabelText('Deadline date (optional)'), { target: { value: '2028-03-01' } });
    fireEvent.change(screen.getByLabelText('Organizer time (optional)'), { target: { value: '00:15' } });
    expect(screen.getByRole('button', { name: 'Save opportunity' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Organizer UTC offset (optional)'), { target: { value: '+05:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(screen.getByText('Deadline 2028-03-01 00:15 UTC+05:30')).toBeInTheDocument();
    expect(JSON.parse(storage.get(key)!).opportunities[0]).toMatchObject({ deadlineTime: '00:15', deadlineUtcOffset: '+05:30' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit opportunity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use date only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(JSON.parse(storage.get(key)!).opportunities[0].deadlineTime).toBeUndefined();
    expect(screen.getByText('Deadline date 2028-03-01')).toBeInTheDocument();
  });

  it('opens the learner-selected study topic and preserves it when editing', () => {
    const openTopic = vi.fn();
    render(<OpportunityPlanner accountId="account-a" handle="Learner" onOpenTopic={openTopic} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add an opportunity' }));
    fireEvent.change(screen.getByLabelText('Competition name'), { target: { value: 'Example' } });
    fireEvent.change(screen.getByLabelText('Official competition link'), { target: { value: url } });
    fireEvent.change(screen.getByLabelText('Study focus (optional)'), { target: { value: 'graphs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Study Graph traversal' }));
    expect(openTopic).toHaveBeenCalledWith('graphs');
    fireEvent.click(screen.getByRole('button', { name: 'Edit opportunity' }));
    expect(screen.getByLabelText('Study focus (optional)')).toHaveValue('graphs');
    fireEvent.change(screen.getByLabelText('Competition name'), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(screen.getByRole('button', { name: 'Study Graph traversal' })).toBeInTheDocument();
  });

  it('saves a plan, checklist and received prize separately for each profile', () => {
    const { rerender } = render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    add();
    const list = screen.getByRole('list', { name: 'Saved opportunities' });
    fireEvent.click(within(list).getByLabelText('Read the official rules'));
    fireEvent.click(within(list).getByLabelText('Submit on the official site'));
    fireEvent.click(within(list).getByRole('button', { name: 'Record received prize' }));
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } });
    fireEvent.change(screen.getByLabelText('Amount received'), { target: { value: '125.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save prize record' }));
    expect(screen.getByText(/Prize received .* USD 125.50/)).toBeInTheDocument();
    expect(screen.getByLabelText('Submit on the official site')).toBeDisabled();
    rerender(<OpportunityPlanner accountId="account-b" handle="Learner" />);
    expect(screen.getByText(/No saved opportunities/)).toBeInTheDocument();
    rerender(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    expect(screen.getByText(/USD 125.50/)).toBeInTheDocument();
  });

  it('requires confirmation before a new link clears the old event’s progress and prize', () => {
    storage.set(key, JSON.stringify({ version: 1, opportunities: [{ ...item(), steps: ['submission'],
      receipt: { currency: 'USD', minorUnits: 100 } }] }));
    render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit opportunity' }));
    fireEvent.change(screen.getByLabelText('Official competition link'), { target: { value: 'https://devpost.com/hackathons/other' } });
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(screen.getByText(/USD 1.00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(screen.queryByText(/USD 1.00/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Submit on the official site')).not.toBeChecked();
    expect(JSON.parse(storage.get(key)!).opportunities[0]).toMatchObject({ steps: [], receipt: null });
  });

  it('keeps the form and original data on a failed write and permits retry', () => {
    render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    add();
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved/);
    expect(screen.getByLabelText('Competition name')).toHaveValue('Example hackathon');
    expect(storage.has(key)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry opportunity storage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(screen.getByText('Example hackathon')).toBeInTheDocument();
  });

  it('preserves unreadable storage and never overwrites a newer edit', () => {
    storage.set(key, '{broken');
    const { unmount } = render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/left untouched/);
    expect(storage.get(key)).toBe('{broken');
    unmount();
    storage.set(key, JSON.stringify({ ...emptyOpportunityStore(), opportunities: [item()] }));
    render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit opportunity' }));
    fireEvent.change(screen.getByLabelText('Competition name'), { target: { value: 'My edit' } });
    storage.set(key, JSON.stringify({ version: 1, opportunities: [{ ...item(), revision: 1, title: 'Other tab' }] }));
    fireEvent.click(screen.getByRole('button', { name: 'Save opportunity' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/plan changed/);
    expect(JSON.parse(storage.get(key)!).opportunities[0].title).toBe('Other tab');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
    expect(screen.getByText('Other tab')).toBeInTheDocument();
  });

  it('updates from storage events and requires confirmation before deletion', () => {
    storage.set(key, JSON.stringify({ version: 1, opportunities: [item()] }));
    render(<OpportunityPlanner accountId="account-a" handle="Learner" />);
    storage.set(key, JSON.stringify({ version: 1, opportunities: [{ ...item(), title: 'Updated', revision: 1 }] }));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(screen.getByText('Updated')).toBeInTheDocument();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete opportunity' }));
    expect(screen.getByText('Updated')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete opportunity' }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/No saved opportunities/)).toBeInTheDocument();
  });
});
