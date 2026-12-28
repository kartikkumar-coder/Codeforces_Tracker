import { describe, expect, it } from 'vitest';
import { createReview } from '@/features/practice/model/reviewScheduler';
import { recordReview } from '@/features/practice/model/reviewHistory';
import { emptyTrainingState, type MistakeEntry, type TrainingState } from '@/features/practice/model/trainingStore';
import {
  createTrainingBackup, parseTrainingBackup, previewTrainingBackup, TRAINING_BACKUP_LIMIT, type BackupProfile,
} from '@/features/practice/model/trainingBackup';

const profile: BackupProfile = { accountId: 'account-a', handle: 'Tourist' };
const now = 1_700_000_000_000;
const card = (id: number) => createReview({ contestId: id, index: 'A', name: 'Problem ' + id, rating: 1200 }, 'graphs', 'manual', now);
const entry = (id: string, note = 'Check boundaries'): MistakeEntry => ({
  id, topicId: 'graphs', category: 'Edge case', note, resolved: false, createdAt: now, updatedAt: now,
});
function state(): TrainingState {
  return { ...emptyTrainingState(), minutes: 30, cards: [card(1001)], journal: [entry('one')],
    reviewHistory: recordReview(undefined, card(1001), 'good', now),
    plan: { date: '2026-12-28', createdAt: now, topicId: 'graphs', level: 'foundation', target: 1200, minutes: 30,
      tasks: [{ id: 'study', kind: 'study', topicId: 'graphs', level: 'foundation', minutes: 15, reason: 'Read guide' }], done: ['study'] } };
}
function backup(s: TrainingState = state()) {
  const file = createTrainingBackup(profile, s, now);
  if (file.error !== null) throw new Error(file.error);
  const parsed = parseTrainingBackup(file.value, profile);
  if (parsed.error !== null) throw new Error(parsed.error);
  return parsed.value;
}

describe('local training backups', () => {
  it('round trips the scoped training sections and preserves account and handle isolation', () => {
    const file = createTrainingBackup(profile, state(), now);
    expect(file.error).toBeNull();
    if (file.error !== null) return;
    const data = JSON.parse(file.value);
    expect(Object.keys(data.training).sort()).toEqual(['cards', 'journal', 'plan', 'reviewHistory']);
    expect(data.profile).toEqual({ accountId: 'account-a', handle: 'tourist' });
    expect(parseTrainingBackup(file.value, { accountId: 'account-a', handle: ' TOURIST ' }).error).toBeNull();
    for (const other of [{ accountId: 'account-b', handle: 'tourist' }, { accountId: 'account-a', handle: 'other' },
      { accountId: null, handle: 'tourist' }]) {
      expect(parseTrainingBackup(file.value, other).error).toMatch(/different account or Codeforces profile/);
    }
    expect(backup().training.plan?.target).toBe(1200);
  });

  it('round trips an effective target and accepts older plans without one', () => {
    const legacy = state();
    expect(backup(legacy).training.plan).not.toHaveProperty('effectiveTarget');
    const current = { ...legacy, plan: { ...legacy.plan!, target: 3000, effectiveTarget: 1200 } };
    expect(backup(current).training.plan).toMatchObject({ target: 3000, effectiveTarget: 1200 });
    const valid = backup(current);
    const invalid = { ...valid, training: { ...valid.training,
      plan: { ...valid.training.plan, effectiveTarget: null } } };
    expect(parseTrainingBackup(JSON.stringify(invalid), profile).error).toMatch(/invalid/);
  });

  it('rejects malformed, oversized, duplicated and silently normalized data', () => {
    const valid = backup();
    expect(parseTrainingBackup('{bad', profile).error).toMatch(/JSON/);
    expect(parseTrainingBackup('x'.repeat(TRAINING_BACKUP_LIMIT + 1), profile).error).toMatch(/2 MB/);
    expect(parseTrainingBackup('😀'.repeat(TRAINING_BACKUP_LIMIT / 3), profile).error).toMatch(/2 MB/);
    expect(parseTrainingBackup(JSON.stringify({ ...valid, version: 2 }), profile).error).toMatch(/supported/);
    const bad = (training: unknown) => parseTrainingBackup(JSON.stringify({ ...valid, training }), profile).error;
    expect(bad({ ...valid.training, cards: [...valid.training.cards, ...valid.training.cards] })).toMatch(/invalid/);
    expect(bad({ ...valid.training, cards: [{ ...valid.training.cards[0],
      problem: { ...valid.training.cards[0].problem, rating: 'bad' } }] })).toMatch(/invalid/);
    expect(bad({ ...valid.training, journal: [{ ...valid.training.journal[0], note: '' }] })).toMatch(/invalid/);
    expect(bad({ ...valid.training, plan: { ...valid.training.plan, target: -1 } })).toMatch(/invalid/);
    expect(bad({ ...valid.training, extra: 'unexpected' })).toMatch(/invalid/);
    expect(createTrainingBackup(profile, { ...state(), cards: [card(1), card(1)] }, now).error).toBeTruthy();
  });

  it('previews additions and keeps local conflicts, dismissals, plan and settings', () => {
    const local = { ...state(), dismissed: ['1003/A'] };
    const incomingCard = { ...card(1001), dueAt: now + 10 };
    const incoming = { ...state(), minutes: 90 as const, plan: null,
      cards: [incomingCard, card(1002), card(1003)],
      journal: [entry('one', 'Different'), entry('two')],
      reviewHistory: { since: now - 1000, events: [
        { ...local.reviewHistory!.events[0], grade: 'again' as const },
        ...recordReview(undefined, card(1002), 'easy', now).events,
      ] } };
    const result = previewTrainingBackup(local, backup(incoming));
    expect(result.error).toBeNull();
    if (result.error !== null) return;
    expect(result.value.summary).toMatchObject({ cardsAdded: 1, journalAdded: 1, reviewsAdded: 1,
      existingKept: 3, conflictingKept: 3, dismissedSkipped: 1 });
    const merged = result.value.merged;
    expect(merged.plan).toEqual(local.plan);
    expect(merged.minutes).toBe(30);
    expect(merged.dismissed).toEqual(['1003/A']);
    expect(merged.cards.find(c => c.problem.contestId === 1001)).toEqual(local.cards[0]);
    expect(merged.journal.find(e => e.id === 'one')).toEqual(local.journal[0]);
    expect(merged.reviewHistory?.events.find(e => e.key === '1001/A')?.grade).toBe('good');
    expect(merged.reviewHistory?.since).toBe(local.reviewHistory?.since);
    expect(merged.cards.some(c => c.problem.contestId === 1003)).toBe(false);
  });

  it('never evicts local review history to make room for an import', () => {
    const local = { ...state(), reviewHistory: { since: 1, events: Array.from({ length: 1000 }, (_, i) => ({
      key: (2000 + i) + '/A', topicId: 'graphs', dueAt: i + 1, reviewedAt: i + 1, grade: 'good' as const,
    })) } };
    const incoming = { ...emptyTrainingState(), reviewHistory: { since: now, events: [{
      key: '9999/A', topicId: 'graphs', dueAt: now, reviewedAt: now, grade: 'good' as const,
    }] } };
    expect(previewTrainingBackup(local, backup(incoming)).error).toMatch(/remove existing/);
    expect(local.reviewHistory.events).toHaveLength(1000);
  });

  it('retains the current plan even when only the archive has a plan', () => {
    const result = previewTrainingBackup(emptyTrainingState(), backup());
    expect(result.error).toBeNull();
    if (result.error === null) {
      expect(result.value.summary.hasArchivedPlan).toBe(true);
      expect(result.value.merged.plan).toBeNull();
    }
  });
});
