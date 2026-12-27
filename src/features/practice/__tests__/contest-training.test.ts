import { describe, expect, it } from 'vitest';
import { acknowledgeContestCheckpoint, contestCheckpoint, contestElapsed, contestProblems, contestStorageKey, contestStrategyReview,
  createContestSession, focusContestProblem, observeContest, parseContestStore,
  transitionContest, type ContestSession } from '@/features/practice/model/contestTraining';
import type { CFProblem, CFSubmission } from '@/shared/types';

const problem: CFProblem = { contestId: 2000, index: 'A', name: 'Example', type: 'PROGRAMMING', rating: 1200, tags: ['implementation'] };
const start = 1_000_000;
function session(): ContestSession {
  return createContestSession('session-1', 2000, 'Past contest', 30, contestProblems([problem], 2000), start)!;
}
function submission(id: number, seconds: number, verdict: string): CFSubmission {
  return { id, contestId: 2000, creationTimeSeconds: seconds, relativeTimeSeconds: 0, problem,
    author: { contestId: 2000, members: [{ handle: 'learner' }] }, programmingLanguage: 'C++17', verdict,
    testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
}

describe('local contest training', () => {
  it('tracks explicit problem order and time across switches, pauses and clock rollback', () => {
    const problems = contestProblems([problem, { ...problem, index: 'B' }], 2000);
    const initial = createContestSession('strategy', 2000, 'Round', 30, problems, start, { goal: 'time-box', checkpointMinutes: 15 })!;
    const a = focusContestProblem(initial, '2000/A', start + 1000);
    const b = focusContestProblem(a, '2000/B', start + 11_000);
    const paused = transitionContest(b, 'pause', start + 21_000);
    const resumed = transitionContest(paused, 'resume', start + 100_000);
    const again = focusContestProblem(resumed, '2000/A', start + 100_000);
    const rollback = transitionContest(again, 'finish', start + 50_000);
    expect(parseContestStore({ version: 1, sessions: [rollback] })).not.toBeNull();
    expect(contestStrategyReview(rollback)).toMatchObject([
      { key: '2000/A', milliseconds: 10_000, firstFocus: start + 1000 },
      { key: '2000/B', milliseconds: 10_000, firstFocus: start + 11_000 },
    ]);
    expect(focusContestProblem(paused, '2000/A', start + 30_000)).toBe(paused);
    expect(focusContestProblem(initial, '2000/C', start + 30_000)).toBe(initial);
  });

  it('acknowledges checkpoints once and keeps judged order separate from tracked visits', () => {
    const initial = createContestSession('strategy', 2000, 'Round', 30, contestProblems([problem], 2000), start,
      { goal: 'balanced', checkpointMinutes: 15 })!;
    expect(contestCheckpoint(initial, start + 900_000)).toBe(1);
    const acknowledged = acknowledgeContestCheckpoint(initial, start + 900_000);
    expect(acknowledged.strategy?.acknowledged).toBe(1);
    expect(acknowledgeContestCheckpoint(acknowledged, start + 900_001)).toBe(acknowledged);
    const finished = transitionContest(acknowledged, 'finish', start + 1_000_000);
    const observed = observeContest(finished, [submission(1, 1002, 'OK'), submission(1, 1002, 'OK')], start + 1_001_000);
    expect(contestStrategyReview(observed)).toMatchObject([{ key: '2000/A', milliseconds: 0, acceptedAt: 1_002_000 }]);
    expect(contestStrategyReview(observed)[0].firstFocus).toBe(Infinity);
    expect(observeContest(observed, [submission(1, 1002, 'OK')], start + 1_001_000)).toBe(observed);
  });

  it('rejects invalid strategy references and preserves legacy sessions', () => {
    const legacy = session();
    expect(parseContestStore({ version: 1, sessions: [legacy] })).not.toBeNull();
    const strategy = { goal: 'balanced', checkpointMinutes: 15, acknowledged: 0,
      work: [{ key: '2000/B', start, end: null }] };
    expect(parseContestStore({ version: 1, sessions: [{ ...legacy, strategy }] })).toBeNull();
    expect(parseContestStore({ version: 1, sessions: [{ ...legacy, strategy: { ...strategy, work: [
      { key: '2000/A', start, end: null }, { key: '2000/A', start, end: null },
    ] } }] })).toBeNull();
  });
  it('builds a stable unique programming problem list and scopes storage', () => {
    const list = contestProblems([problem, problem, { ...problem, index: 'B' }, { ...problem, contestId: 2001 },
      { ...problem, index: 'C', type: 'QUESTION' }], 2000);
    expect(list.map(p => p.problem.index)).toEqual(['A', 'B']);
    expect(list[0].topicId).toBe('implementation');
    expect(contestStorageKey('one', 'Tourist')).toBe(contestStorageKey('one', 'tourist'));
    expect(contestStorageKey('one', 'tourist')).not.toBe(contestStorageKey('two', 'tourist'));
  });

  it('recovers elapsed time across pauses and finishes at the deadline after a long absence', () => {
    const paused = transitionContest(session(), 'pause', start + 60_000);
    expect(contestElapsed(paused, start + 600_000)).toBe(60_000);
    const resumed = transitionContest(paused, 'resume', start + 600_000);
    expect(contestElapsed(resumed, start + 660_000)).toBe(120_000);
    const finished = transitionContest(resumed, 'finish', start + 4_000_000);
    expect(finished.status).toBe('finished');
    expect(finished.endedAt).toBe(start + 600_000 + 1_740_000);
    expect(contestElapsed(finished, start + 9_000_000)).toBe(1_800_000);
    expect(transitionContest(finished, 'resume', start + 9_000_000)).toBe(finished);
    expect(parseContestStore({ version: 1, sessions: [finished] })).not.toBeNull();
  });

  it('counts each problem once and excludes prior and paused attempts from timed results', () => {
    const paused = transitionContest(session(), 'pause', start + 10_000);
    const resumed = transitionContest(paused, 'resume', start + 30_000);
    const finished = transitionContest(resumed, 'finish', start + 50_000);
    const previous = observeContest(finished, [submission(1, 999, 'OK'), submission(2, 1020, 'OK')], start + 60_000);
    expect(previous.evidence).toEqual([]);
    const pending = observeContest(previous, [submission(3, 1002, 'TESTING')], start + 60_000);
    expect(pending.evidence[0]).toMatchObject({ attempted: true, acceptedDuring: false });
    const accepted = observeContest(pending, [submission(3, 1002, 'TESTING'), submission(3, 1002, 'OK'),
      submission(4, 1003, 'OK')], start + 60_000);
    expect(accepted.evidence).toHaveLength(1);
    expect(accepted.evidence[0]).toMatchObject({ acceptedDuring: true, acceptedAfter: false });
    expect(observeContest(accepted, [submission(3, 1002, 'OK')], start + 60_000)).toBe(accepted);
  });

  it('separates post-session acceptance and clamps a suspended running timer before observing', () => {
    const expired = observeContest(session(), [submission(1, 2801, 'OK'), submission(2, 9000, 'OK')], start + 1_900_000);
    expect(expired.status).toBe('finished');
    expect(expired.endedAt).toBe(start + 1_800_000);
    expect(expired.evidence[0]).toMatchObject({ attempted: false, acceptedDuring: false, acceptedAfter: true });
    expect(observeContest(session(), [submission(2, 9000, 'OK')], start + 1000).evidence).toEqual([]);
  });

  it('rejects corrupted or conflicting saved sessions without replacing them', () => {
    const s = session();
    expect(parseContestStore({ version: 1, sessions: [s, s] })).toBeNull();
    expect(parseContestStore({ version: 1, sessions: [{ ...s, segments: [{ start, end: start + 1 }] }] })).toBeNull();
    expect(parseContestStore({ version: 1, sessions: [{ ...s, selfSolved: ['2000/B'] }] })).toBeNull();
    expect(parseContestStore({ version: 1, sessions: [s, { ...s, id: 'other' }] })).toBeNull();
  });
});
