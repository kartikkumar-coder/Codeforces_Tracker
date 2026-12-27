import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/testing/setup';
import CheckpointReviewQueue from '@/features/practice/components/CheckpointReviewQueue';
import {
  CHECKPOINT_FIRST_REVIEW_MS as DAY, checkpointStorageKey, getCheckpointSuggestions, recordCheckpoint, saveCheckpoint,
} from '@/features/practice/model/topicCheckpoint';

const now = 1_700_000_000_000;
const storage = new Map<string, string>();
const onOpen = vi.fn();
beforeEach(() => {
  storage.clear();
  vi.spyOn(Date, 'now').mockReturnValue(now);
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('checkpoint review queue', () => {
  it('prioritizes missed ideas, then due checks, and respects skipped and future topics', () => {
    const entries = new Map([
      ['graphs', recordCheckpoint(null, 2, now - 1)!],
      ['trees', recordCheckpoint(null, 3, now - DAY)!],
      ['dp', recordCheckpoint(null, 3, now - DAY - 1)!],
      ['strings', recordCheckpoint(null, 3, now)!],
      ['dsu', recordCheckpoint(null, 1, now + 1)!],
    ]);
    expect(getCheckpointSuggestions(entries, now, ['trees']).map(s => [s.topicId, s.kind]))
      .toEqual([['graphs', 'review'], ['dp', 'due']]);
  });

  it('shows only this profile, updates after a save and opens only on explicit action', () => {
    saveCheckpoint(checkpointStorageKey('profile:b', 'trees'), null, 2, now);
    const { rerender } = render(<CheckpointReviewQueue key="a" learningKey="profile:a" skippedTopicIds={[]} onOpen={onOpen} />);
    expect(screen.queryByText('Recall to revisit')).not.toBeInTheDocument();
    act(() => { saveCheckpoint(checkpointStorageKey('profile:a', 'graphs'), null, 1, now); });
    expect(screen.getByText(/Graph traversal · Review missed ideas/)).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open Graph traversal' }));
    expect(onOpen).toHaveBeenCalledWith('graphs');
    rerender(<CheckpointReviewQueue key="b" learningKey="profile:b" skippedTopicIds={[]} onOpen={onOpen} />);
    expect(screen.getByText(/Trees · Review missed ideas/)).toBeInTheDocument();
    expect(screen.queryByText(/Graph traversal · Review missed ideas/)).not.toBeInTheDocument();
  });

  it('refreshes from storage events and removes completed or skipped suggestions', () => {
    const key = checkpointStorageKey('profile:a', 'graphs');
    storage.set(key, JSON.stringify(recordCheckpoint(null, 2, now)));
    const { rerender } = render(<CheckpointReviewQueue learningKey="profile:a" skippedTopicIds={[]} onOpen={onOpen} />);
    expect(screen.getByText(/Graph traversal · Review missed ideas/)).toBeInTheDocument();
    rerender(<CheckpointReviewQueue learningKey="profile:a" skippedTopicIds={['graphs']} onOpen={onOpen} />);
    expect(screen.queryByText('Recall to revisit')).not.toBeInTheDocument();
    rerender(<CheckpointReviewQueue learningKey="profile:a" skippedTopicIds={[]} onOpen={onOpen} />);
    storage.set(key, JSON.stringify(recordCheckpoint(null, 3, now)));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(screen.queryByText('Recall to revisit')).not.toBeInTheDocument();
  });
});
