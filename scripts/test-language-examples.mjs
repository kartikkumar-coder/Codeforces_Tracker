import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ts from 'typescript';

// Load the same examples shown by Solve without maintaining a second copy.
function moduleUrl(source) {
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
}
const language = moduleUrl(readFileSync('src/features/solve/model/solutionLanguage.ts', 'utf8'));
const examples = readFileSync('src/features/solve/model/languageExamples.ts', 'utf8')
  .replace("'@/features/solve/model/solutionLanguage'", JSON.stringify(language));
const { languageExample } = await import(moduleUrl(examples));
const fixtures = [
  [{ contestId: 4, index: 'A' }, [['2\n', 'NO'], ['8\n', 'YES'], ['3\n', 'NO']]],
  [{ contestId: 580, index: 'A' }, [['5\n1 2 2 1 3\n', '3'], ['1\n7\n', '1']]],
  [{ contestId: 279, index: 'B' }, [['4 5\n3 1 2 4\n', '2'], ['3 1\n5 6 7\n', '0'], ['4 10\n1 2 3 4\n', '4']]],
];
const dir = mkdtempSync(path.join(tmpdir(), 'cf-language-examples-'));
function run(command, args, input = '') {
  const result = spawnSync(command, args, { cwd: dir, input, encoding: 'utf8', timeout: 30_000, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error ?? result.stderr ?? result.stdout}`);
  return result.stdout.trim();
}
try {
  for (const [target, cases] of fixtures) {
    for (const lang of ['cpp17', 'python3', 'java17']) {
      const source = languageExample(target, lang).source;
      let command, args;
      if (lang === 'cpp17') {
        writeFileSync(path.join(dir, 'main.cpp'), source);
        run(process.env.CXX || 'g++', ['-std=c++17', '-O2', 'main.cpp', '-o', 'main']);
        command = path.join(dir, process.platform === 'win32' ? 'main.exe' : 'main'); args = [];
      } else if (lang === 'java17') {
        writeFileSync(path.join(dir, 'Main.java'), source);
        run(process.env.JAVAC || 'javac', ['--release', '17', 'Main.java']);
        command = process.env.JAVA || 'java'; args = ['-cp', dir, 'Main'];
      } else {
        writeFileSync(path.join(dir, 'main.py'), source);
        command = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'); args = ['main.py'];
      }
      for (const [input, expected] of cases) {
        const actual = run(command, args, input);
        if (actual !== expected) throw new Error(`${target.contestId}${target.index} ${lang}: expected ${expected}, got ${actual}`);
      }
      console.log(`PASS ${target.contestId}${target.index} ${lang}`);
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
