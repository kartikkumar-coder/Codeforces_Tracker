import { describe, expect, it } from 'vitest';
import { MAX_DRAFT_BUNDLE_BYTES, mergeDraftTests, parseSolveDraft, serializeSolveDraft, type PortableSolveDraft } from '@/features/solve/model/portableDraft';

const draft: PortableSolveDraft = {
  format: 'cf-tracker-solve-draft', version: 1, contestId: 1801, index: 'A',
  language: 'python3', source: 'print(1)\n', comparison: 'exact',
  tests: [{ input: '1\n', expected: '1\n' }],
};

describe('portable Solve drafts', () => {
  it('round trips only the supported fields', () => {
    expect(parseSolveDraft(serializeSolveDraft(draft), 1801, 'A')).toEqual(draft);
    const extra = { ...draft, privateField: 'ignored', tests: [{ ...draft.tests[0], id: 'ignored' }] };
    expect(parseSolveDraft(JSON.stringify(extra), 1801, 'A')).toEqual(draft);
  });

  it('rejects mismatched, malformed, unsupported and oversized files', () => {
    expect(() => parseSolveDraft('{', 1801, 'A')).toThrow(/valid JSON/);
    expect(() => parseSolveDraft('null', 1801, 'A')).toThrow(/not a Solve/);
    expect(() => parseSolveDraft(JSON.stringify({ ...draft, version: 2 }), 1801, 'A')).toThrow(/unsupported/);
    expect(() => parseSolveDraft(JSON.stringify(draft), 1801, 'B')).toThrow(/matching problem/);
    for (const invalid of [
      { language: '__proto__' }, { source: null }, { comparison: 'loose' },
      { tests: [{ input: 1, expected: '' }] }, { tests: Array(101).fill({ input: '', expected: '' }) },
    ]) {
      expect(() => parseSolveDraft(JSON.stringify({ ...draft, ...invalid }), 1801, 'A')).toThrow(/invalid/);
    }
    const large = { ...draft, source: String.fromCharCode(0xe9).repeat(MAX_DRAFT_BUNDLE_BYTES / 2) };
    expect(() => serializeSolveDraft(large)).toThrow(/limit/);
    expect(() => parseSolveDraft(JSON.stringify(large), 1801, 'A')).toThrow(/larger/);
  });

  it('appends only distinct cases without changing existing identities', () => {
    const existing = [{ id: 'kept', input: '1', expected: '2' }];
    const merged = mergeDraftTests(existing, [
      { input: '1', expected: '2' }, { input: '1', expected: '3' }, { input: '1', expected: '3' },
    ], () => 'new');
    expect(merged).toEqual([...existing, { id: 'new', input: '1', expected: '3' }]);
    expect(existing).toHaveLength(1);
  });
});
