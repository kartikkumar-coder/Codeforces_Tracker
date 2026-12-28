import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { PracticeLearningPath } from '@/features/practice/components/PracticeLearningPath';
import { labDraftKey } from '@/features/practice/model/studyLab';
import { learningStorageKey } from '@/features/practice/model/learning';

vi.mock('@/features/practice/components/WeeklyDashboard', () => ({ WeeklyDashboard: () => null }));
vi.mock('@/features/practice/components/ContestPreparation', () => ({ ContestPreparation: () => null }));
vi.mock('@/features/practice/components/TopicRecallCheckpoint', () => ({ default: () => null }));

const storage = new Map<string, string>();
const props = { accountId: 'account-a', handle: 'learner', hasProfile: true, target: 1200, customTarget: false,
  onTargetChange: vi.fn(), problems: [], problemsLoading: false, problemsFailed: false, submissions: [],
  submissionsLoading: false, queued: [], onSave: vi.fn(), saving: false };

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
});
afterEach(() => { vi.restoreAllMocks(); });

async function openLab() {
  fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'binary-search' } });
  fireEvent.click(within(screen.getByRole('group', { name: 'Study and problem levels' })).getByRole('button', { name: /Advanced/ }));
  fireEvent.click(await screen.findByText('Code this lab locally', {}, { timeout: 10_000 }));
  return screen.findByLabelText('Lab code', {}, { timeout: 10_000 });
}

describe('Practice lab profile handoff', () => {
  it('does not load another account’s code and restores it on return', async () => {
    const view = render(<PracticeLearningPath {...props} />);
    fireEvent.change(await openLab(), { target: { value: 'account A code' } });
    expect(JSON.parse(storage.get(labDraftKey(learningStorageKey('account-a', 'learner'), 'binary-search', 'cpp17'))!).source)
      .toBe('account A code');
    view.rerender(<PracticeLearningPath {...props} accountId="account-b" />);
    expect(await openLab()).not.toHaveValue('account A code');
    view.rerender(<PracticeLearningPath {...props} />);
    expect(await openLab()).toHaveValue('account A code');
  }, 20_000);
});
