import { SOLUTION_LANGUAGES, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';

export interface CustomTest {
  id: string;
  input: string;
  expected: string;
}

export interface PortableSolveDraft {
  format: 'cf-tracker-solve-draft';
  version: 1;
  contestId: number;
  index: string;
  language: SolutionLanguage;
  source: string;
  comparison: 'tokens' | 'exact';
  tests: Array<{ input: string; expected: string }>;
}

export const MAX_DRAFT_BUNDLE_BYTES = 1024 * 1024;
const MAX_BUNDLE_TESTS = 100;

export function serializeSolveDraft(draft: PortableSolveDraft): string {
  const json = JSON.stringify(draft, null, 2);
  if (new TextEncoder().encode(json).byteLength > MAX_DRAFT_BUNDLE_BYTES || draft.tests.length > MAX_BUNDLE_TESTS) {
    throw new Error('This draft exceeds the bundle limit of 1 MB or 100 custom tests. Download the source separately.');
  }
  return json;
}

/** Accept only the documented fields and the currently open problem. */
export function parseSolveDraft(json: string, contestId: number, index: string): PortableSolveDraft {
  if (new TextEncoder().encode(json).byteLength > MAX_DRAFT_BUNDLE_BYTES) throw new Error('The draft bundle is larger than 1 MB.');
  let value: unknown;
  try { value = JSON.parse(json); } catch { throw new Error('This file is not valid JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('This is not a Solve draft bundle.');
  const draft = value as Partial<PortableSolveDraft>;
  if (draft.format !== 'cf-tracker-solve-draft' || draft.version !== 1) throw new Error('This draft bundle format or version is unsupported.');
  if (draft.contestId !== contestId || draft.index !== index) throw new Error('Open the matching problem before importing this draft.');
  if (!SOLUTION_LANGUAGES.some(item => item.value === draft.language) || typeof draft.source !== 'string'
    || (draft.comparison !== 'tokens' && draft.comparison !== 'exact') || !Array.isArray(draft.tests)
    || draft.tests.length > MAX_BUNDLE_TESTS || draft.tests.some(test => !test || typeof test !== 'object'
      || typeof test.input !== 'string' || typeof test.expected !== 'string')) {
    throw new Error('The draft bundle contains invalid language, source, comparison or test data.');
  }
  return {
    format: 'cf-tracker-solve-draft', version: 1, contestId, index,
    language: draft.language as SolutionLanguage, source: draft.source, comparison: draft.comparison,
    tests: draft.tests.map(({ input, expected }) => ({ input, expected })),
  };
}

/** Append unique imported cases while preserving all existing cases and their IDs. */
export function mergeDraftTests(existing: readonly CustomTest[], incoming: PortableSolveDraft['tests'], createId: () => string): CustomTest[] {
  const merged = [...existing];
  for (const test of incoming) {
    if (!merged.some(item => item.input === test.input && item.expected === test.expected)) {
      merged.push({ id: createId(), input: test.input, expected: test.expected });
    }
  }
  return merged;
}
