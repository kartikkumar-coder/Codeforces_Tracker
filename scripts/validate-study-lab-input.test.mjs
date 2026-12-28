import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStudyLabInput } from './validate-study-lab-input.mjs';

test('rejects malformed ranges, extra tokens and out-of-bound values', () => {
  assert.doesNotThrow(() => validateStudyLabInput('prefix-sums', '2 1\n1 2\n0 2 1000000000'));
  for (const input of ['2 1 1 2 2 1 0', '2 1 1 2 0 3 0', '1 0 4 extra', '1 0 1000000001']) {
    assert.throws(() => validateStudyLabInput('prefix-sums', input));
  }
  assert.throws(() => validateStudyLabInput('backtracking', '1 10001 2'));
  assert.throws(() => validateStudyLabInput('unknown', '1'));
});

test('checks structural promises for trees and dynamic connectivity', () => {
  assert.doesNotThrow(() => validateStudyLabInput('trees', '3 1 1 2 2 3 1 3'));
  assert.throws(() => validateStudyLabInput('trees', '3 0 1 2 2 1'));
  assert.doesNotThrow(() => validateStudyLabInput('dsu', '2 3 + 1 1 2 - 1 ? 1 2'));
  assert.throws(() => validateStudyLabInput('dsu', '2 2 + 1 1 2 + 1 1 2'));
  assert.throws(() => validateStudyLabInput('dsu', '2 1 - 1'));
});
