import type { LocalTestResult } from '@/features/solve/model/solutionRunner';

const tokens = (value: string) => value.trim().split(/\s+/).filter(Boolean);
const numeric = (value: string) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value);

/** Suggest one small experiment from observed output, without diagnosing the algorithm. */
export function nextTestExperiment(result: LocalTestResult): string | null {
  if (result.verdict === 'error') {
    return 'Read the first error in standard error, then rerun the smallest valid input that reproduces it.';
  }
  if (result.verdict !== 'failed') return null;
  const actual = tokens(result.actual), expected = tokens(result.expected);
  let index = 0;
  while (index < actual.length && index < expected.length && actual[index] === expected[index]) index++;
  if (index === actual.length && index === expected.length && result.comparison === 'exact') {
    return 'Compare spaces, line breaks and the final newline in the two outputs. Print one small case with the required formatting.';
  }
  if (index === actual.length && index < expected.length) {
    return 'Check how many answers the input requires. Trace a small case through the final iteration and compare the number of printed answers.';
  }
  if (index === expected.length && index < actual.length) {
    return 'Check for an extra print or debug line. Run a one-item case and count the answers the statement requires.';
  }
  if (index < actual.length && index < expected.length && actual[index].toLowerCase() === expected[index].toLowerCase()) {
    return 'Compare the required spelling and letter case with your printed answer on this input.';
  }
  if (index < actual.length && index < expected.length && numeric(actual[index]) && numeric(expected[index])) {
    return 'Calculate the first differing value by hand on a small valid input. Compare intermediate values and check the numeric bounds.';
  }
  return 'Trace the first differing answer by hand on this input. Then try a smaller valid case that exercises the same decision.';
}
