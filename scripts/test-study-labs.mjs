import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { validateStudyLabInput } from './validate-study-lab-input.mjs';

const directory = mkdtempSync(join(tmpdir(), 'cf-study-labs-'));
const binary = join(directory, process.platform === 'win32' ? 'runner.exe' : 'runner');
const source = fileURLToPath(new URL('./study-lab-fixture-runner.cpp', import.meta.url));
const casesFile = new URL('../src/features/practice/study/labCases.json', import.meta.url);
const labs = JSON.parse(readFileSync(casesFile, 'utf8'));
const normalize = value => value.trim().split(/\s+/).filter(Boolean).join(' ');
try {
  execFileSync(process.env.CXX || 'g++', [
    '-std=c++17', '-O2', '-Wall', '-Wextra', '-Werror', source, '-o', binary,
  ], { stdio: 'inherit' });
  let count = 0;
  for (const [topic, lab] of Object.entries(labs)) {
    assert.ok(lab.input && lab.output && lab.cases.length >= 3, topic);
    for (const [input, expected] of lab.cases) {
      validateStudyLabInput(topic, input);
      const actual = execFileSync(binary, [topic], { input, encoding: 'utf8', timeout: 15_000 });
      assert.equal(normalize(actual), normalize(expected), `Fixture mismatch for ${topic}: ${JSON.stringify(input)}`);
      count++;
    }
  }
  console.log(`Verified ${count} runnable fixtures across ${Object.keys(labs).length} topics.`);
} finally {
  if (existsSync(binary)) unlinkSync(binary);
  rmdirSync(directory);
}
