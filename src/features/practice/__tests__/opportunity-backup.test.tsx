import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OpportunityPlanner } from '@/features/practice/components/OpportunityPlanner';
import { createOpportunityBackup, OPPORTUNITY_BACKUP_LIMIT, parseOpportunityBackup, previewOpportunityBackup } from '@/features/practice/model/opportunityBackup';
import { createOpportunity, opportunityStorageKey, type Opportunity, type OpportunityStore } from '@/features/practice/model/opportunityPlanner';

const profile = { accountId: 'account-a', handle: 'Learner' };
const key = opportunityStorageKey(profile.accountId, profile.handle);
const store = new Map<string, string>();
const item = (id: string): Opportunity => createOpportunity(id, `Event ${id}`, `https://devpost.com/hackathons/${id}`, '2028-02-29', 'graphs')!;
const plans = (...opportunities: Opportunity[]): OpportunityStore => ({ version: 1, opportunities });
function backup(data: OpportunityStore) {
  const result = createOpportunityBackup(profile, data, 1000);
  if (result.error !== null) throw new Error(result.error);
  return result.value;
}
function select(text: string) {
  fireEvent.change(screen.getByLabelText('Choose an opportunity backup to preview'), {
    target: { files: [{ size: text.length, text: async () => text }] },
  });
}

beforeEach(() => {
  store.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => store.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, value) => { store.set(k, value); });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('opportunity backups', () => {
  it('round trips exact deadlines and distinguishes conflicting times from duplicates', () => {
    const timed = { ...item('one'), deadlineTime: '00:15', deadlineUtcOffset: '+05:30' };
    const source = parseOpportunityBackup(backup(plans(timed)), profile).value!;
    expect(source.store.opportunities[0]).toEqual(timed);
    expect(previewOpportunityBackup(plans(timed), source).value?.duplicates).toBe(1);
    expect(previewOpportunityBackup(plans({ ...timed, deadlineUtcOffset: '+04:00' }), source).value?.conflicts).toBe(1);
    expect(createOpportunityBackup(profile, plans({ ...timed, deadlineUtcOffset: '+15:00' }), 1000).error).toBeTruthy();
    expect(parseOpportunityBackup(backup(plans(item('legacy'))), profile).value?.store.opportunities[0]).toEqual(item('legacy'));
  });

  it('round trips private profile data and rejects mismatched profiles, invalid data and oversized files', () => {
    const saved = { ...item('one'), steps: ['submission'] as const, receipt: { currency: 'USD' as const, minorUnits: 1234 } };
    const text = backup(plans({ ...saved, steps: [...saved.steps] }));
    expect(parseOpportunityBackup(text, { ...profile, handle: 'LEARNER' }).value?.store.opportunities[0]).toEqual(saved);
    expect(parseOpportunityBackup(text, { ...profile, accountId: null }).error).toMatch(/different account/);
    expect(parseOpportunityBackup(text, { ...profile, handle: 'other' }).error).toMatch(/different account/);
    expect(parseOpportunityBackup('{', profile).error).toMatch(/JSON/);
    expect(parseOpportunityBackup(' '.repeat(OPPORTUNITY_BACKUP_LIMIT + 1), profile).error).toMatch(/256 KB/);
    const raw = JSON.parse(text);
    for (const change of [{ url: 'https://evil.test/' }, { receipt: { currency: 'USD', minorUnits: -1 } }, { extra: true }]) {
      const invalid = JSON.stringify({ ...raw, store: { version: 1, opportunities: [{ ...saved, ...change, steps: [...saved.steps] }] } });
      expect(parseOpportunityBackup(invalid, profile).error).toMatch(/invalid/);
    }
    expect(createOpportunityBackup(profile, plans({ ...item('one'), title: 'bad\nname' }), 0).error).toBeTruthy();
  });

  it('merges additions without overwriting IDs, URLs, receipts or exceeding capacity', () => {
    const local = { ...item('one'), revision: 5, steps: ['submission'] as const, receipt: { currency: 'USD' as const, minorUnits: 100 } };
    const current = plans({ ...local, steps: [...local.steps] }, ...Array.from({ length: 18 }, (_, n) => item(`local${n}`)));
    const raw = JSON.parse(backup(plans(item('one'))));
    const incoming = parseOpportunityBackup(JSON.stringify({ ...raw, store: plans({ ...local, steps: [...local.steps], revision: 1 },
      { ...item('other'), url: item('one').url }, { ...item('one'), url: item('different').url }, item('new'), item('overflow')) }), profile);
    // Duplicate IDs and URLs are rejected at the file boundary.
    expect(incoming.error).toBeTruthy();
    const valid = parseOpportunityBackup(JSON.stringify({ ...raw, store: plans({ ...local, steps: [...local.steps], revision: 1 },
      { ...item('other'), url: item('one').url }) }), profile);
    expect(valid.error).toBeTruthy();
    const source = parseOpportunityBackup(backup(plans({ ...local, steps: [...local.steps], revision: 1 }, item('new'), item('overflow'))), profile).value!;
    const result = previewOpportunityBackup(current, source).value!;
    expect(result).toMatchObject({ added: 1, duplicates: 1, conflicts: 0, atCapacity: 1 });
    expect(result.merged.opportunities[0]).toEqual(current.opportunities[0]);
    const conflict = parseOpportunityBackup(backup(plans({ ...item('different'), url: item('one').url })), profile).value!;
    expect(previewOpportunityBackup(current, conflict).value?.conflicts).toBe(1);
  });

  it('previews before writing, rechecks changes, and permits a safe retry', async () => {
    store.set(key, JSON.stringify(plans(item('local'))));
    render(<OpportunityPlanner accountId={profile.accountId} handle={profile.handle} />);
    fireEvent.click(screen.getByText('Back up or restore opportunity plans'));
    select(backup(plans(item('new'))));
    await screen.findByRole('heading', { name: 'Opportunity backup preview' });
    expect(screen.getByText('Plans to add · 1')).toBeInTheDocument();
    expect(JSON.parse(store.get(key)!).opportunities).toHaveLength(1);
    store.set(key, JSON.stringify(plans(item('local'), item('other'))));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm local merge' }));
    expect(await screen.findByText(/Plans changed or could not be saved/)).toBeInTheDocument();
    expect(JSON.parse(store.get(key)!).opportunities).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Retry opportunity storage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm local merge' }));
    await waitFor(() => expect(JSON.parse(store.get(key)!).opportunities).toHaveLength(3));
    expect(screen.getByText('Opportunity plans merged in this browser.')).toBeInTheDocument();
  });

  it('ignores a delayed file read after switching profiles', async () => {
    let finish!: (text: string) => void;
    const pending = new Promise<string>(resolve => { finish = resolve; });
    const { rerender } = render(<OpportunityPlanner accountId={profile.accountId} handle={profile.handle} />);
    fireEvent.change(screen.getByLabelText('Choose an opportunity backup to preview'), { target: { files: [{ size: 10, text: () => pending }] } });
    rerender(<OpportunityPlanner accountId="account-b" handle="Learner" />);
    await act(async () => { finish(backup(plans(item('new')))); await pending; });
    expect(screen.queryByRole('heading', { name: 'Opportunity backup preview' })).not.toBeInTheDocument();
    expect(store.size).toBe(0);
  });
});
