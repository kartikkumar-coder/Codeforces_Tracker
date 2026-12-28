import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPracticeCatalogFromProblems } from '@/testing/practiceCatalogFixture';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { Practice } from '@/features/practice/Practice';
import { cfApi } from '@/shared/api/api';
import { trainingSyncApi } from '@/features/practice/model/trainingSyncApi';

const storage = new Map<string, string>();

function Harness({ handle = 'alpha' }: { handle?: string }) {
  const [targets, setTargets] = useState<Record<string, number | null>>({ alpha: 1700 });
  return <Practice accountId={null} handle={handle} rating={1200} selectedTarget={targets[handle] ?? null}
    onTargetChange={target => setTargets(current => ({ ...current, [handle]: target }))}
    submissions={[]} canLoadOlder={false} />;
}

beforeEach(() => {
  mockPracticeCatalogFromProblems();
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  vi.mocked(localStorage.removeItem).mockImplementation(key => { storage.delete(key); });
  vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: [], problemStatistics: [] });
  vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [], stale: false });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('adaptive practice controls', () => {
  it('preserves the original manual target through adaptive mode and level changes', async () => {
    const get = vi.spyOn(trainingSyncApi, 'get');
    render(<Harness />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const target = screen.getByLabelText('Preferred problem rating');
    fireEvent.change(target, { target: { value: 'adaptive' } });
    expect(target).toHaveValue('adaptive');
    expect(screen.getByText(/low confidence/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    expect(target).toHaveValue('adaptive');
    fireEvent.change(target, { target: { value: 'restore' } });
    expect(target).toHaveValue('1700');
    fireEvent.click(screen.getByRole('button', { name: /Foundation.*Rating/ }));
    const plan = screen.getByRole('region', { name: 'Today’s training plan' });
    expect(within(plan).getByText(/preference 1,700/)).toBeInTheDocument();
    expect(target).not.toHaveValue('adaptive');
    expect(get).not.toHaveBeenCalled();
  });

  it('scopes adaptive settings to the profile and lets a manual selection end adaptation', async () => {
    const { rerender } = render(<Harness />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.change(screen.getByLabelText('Preferred problem rating'), { target: { value: 'adaptive' } });
    rerender(<Harness handle="beta" />);
    expect(screen.getByLabelText('Preferred problem rating')).toHaveValue('auto');
    rerender(<Harness handle="alpha" />);
    const target = screen.getByLabelText('Preferred problem rating');
    expect(target).toHaveValue('adaptive');
    const numeric = within(target).getAllByRole('option').find(option => /^\d+$/.test((option as HTMLOptionElement).value))!;
    fireEvent.change(target, { target: { value: (numeric as HTMLOptionElement).value } });
    expect(target).not.toHaveValue('adaptive');
    expect(screen.queryByText(/low confidence/)).not.toBeInTheDocument();
  });
});
