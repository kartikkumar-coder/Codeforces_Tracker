import assert from 'node:assert/strict';
import test from 'node:test';
import { boundaryViolation, localTarget } from './check-architecture.mjs';

test('resolves aliases and relative imports', () => {
  assert.equal(localTarget('src/shared/api/client.ts', '@/features/practice/model/targets'), 'src/features/practice/model/targets');
  assert.equal(localTarget('src/shared/api/client.ts', '../../app/App'), 'src/app/App');
  assert.equal(localTarget('src/shared/api/client.ts', 'react'), null);
});

test('keeps shared code independent of app and features', () => {
  assert.ok(boundaryViolation('src/shared/api/client.ts', 'src/features/practice/model/targets.ts'));
  assert.ok(boundaryViolation('src/shared/hooks/useThing.ts', 'src/app/App.tsx'));
  assert.equal(boundaryViolation('src/shared/api/client.ts', 'src/shared/types/index.ts'), null);
});

test('keeps feature models independent of UI', () => {
  assert.ok(boundaryViolation('src/features/solve/model/runner.ts', 'src/features/solve/components/Editor.tsx'));
  assert.ok(boundaryViolation('src/features/practice/study/types.ts', 'src/shared/components/Button.tsx'));
  assert.equal(boundaryViolation('src/features/practice/study/types.ts', 'src/features/practice/model/mastery.ts'), null);
});
