import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/testing/setup';
import { GoalPathPanel } from '@/features/practice/components/GoalPathPanel';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getGoalEvidenceReview } from '@/features/practice/model/goalLearningPath';
import { mergeLearningPreferences, readLearningPreferences, readLearningPreferencesForUpdate, topicSelfReportDates } from '@/features/practice/model/learning';
import { emptyMasteryBands, summarizeMastery } from '@/features/practice/model/mastery';

const topic = PRACTICE_TOPICS.find(item => item.id === 'implementation')!;
const record = { topicId: topic.id, contestId: 2001, index: 'A', name: 'Example', rating: 800 };
const bands = { ...emptyMasteryBands(), foundation: 8, developing: 2, proficient: 3, advanced: 2 };

afterEach(() => vi.restoreAllMocks());

describe('practice evidence dates', () => {
  it('preserves legacy undated marks and round-trips dated marks', () => {
    const preferences = { selectedTopic: topic.id, read: [], skipped: [], practiced: [record, { ...record, contestId: 2002, recordedAt: 1700000000000 }] };
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(preferences));
    expect(readLearningPreferencesForUpdate('key')?.practiced).toEqual(preferences.practiced);
    expect(readLearningPreferences('key').practiced).toEqual(preferences.practiced);
    expect(topicSelfReportDates(topic, preferences.practiced)).toEqual({ latest: 1700000000000, undated: true });
  });

  it('does not overwrite malformed timestamps or use them as evidence', () => {
    const invalid = { ...record, recordedAt: -1 };
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({ selectedTopic: null, read: [], skipped: [], practiced: [invalid] }));
    expect(readLearningPreferencesForUpdate('key')).toBeNull();
    expect(topicSelfReportDates(topic, [invalid])).toEqual({ latest: null, undated: true });
    expect(topicSelfReportDates(topic, [{ ...record, topicId: 'sorting', recordedAt: 1700000000000 }])).toEqual({ latest: null, undated: false });
  });

  it('retains a dated mark when merging a legacy duplicate from another profile', () => {
    const empty = { selectedTopic: null, read: [], skipped: [], practiced: [] };
    const merged = mergeLearningPreferences({ ...empty, practiced: [record] },
      { ...empty, practiced: [{ ...record, recordedAt: 1700000000000 }] });
    expect(merged.practiced).toEqual([{ ...record, recordedAt: 1700000000000 }]);
  });

  it('offers a voluntary review for self-reported coverage without changing the goal', () => {
    const goal = { kind: 'topic' as const, topicId: topic.id };
    const masteries = new Map([[topic.id, summarizeMastery(bands, 0, 15)]]);
    expect(getGoalEvidenceReview({ goal, masteries })).toEqual({ topicId: topic.id, level: 'advanced' });
    expect(getGoalEvidenceReview({ goal, masteries, skipped: [topic.id] })).toBeNull();
    const open = vi.fn();
    render(<GoalPathPanel goal={{ ...goal, rating: null, weeklyMinutes: 60, updatedAt: 1 }} diagnostic={null} masteries={masteries}
      onGoal={vi.fn()} onDiagnostic={vi.fn()} onOpen={open} />);
    expect(screen.getByText(/Practice milestones for this goal are recorded/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Review Implementation practice/ }));
    expect(open).toHaveBeenCalledWith(topic.id, 'advanced');
  });

  it('does not suggest a self-report review when the evidence is judged only', () => {
    const masteries = new Map([[topic.id, summarizeMastery(bands, 15, 0)]]);
    expect(getGoalEvidenceReview({ goal: { kind: 'topic', topicId: topic.id }, masteries })).toBeNull();
  });
});
