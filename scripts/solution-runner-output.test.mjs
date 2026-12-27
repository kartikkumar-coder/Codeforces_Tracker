import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/solve/workers/solutionRunner.worker.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const context = { TextDecoder, self: { addEventListener() {} } };
runInNewContext(compiled, context);
const BoundedOutput = runInNewContext('BoundedOutput', context);
const pythonTemplate = source.match(/const output = await pyodide\.runPythonAsync\(`([\s\S]*?)`\);/)?.[1];
assert.ok(pythonTemplate, 'Python runner template must be present');
const pythonHarness = runInNewContext('`' + pythonTemplate + '`');

function runPython(program, input = '') {
  const driver = `import ast, json, sys
data = json.loads(sys.stdin.buffer.read().decode('utf-8'))
tree = ast.parse(data['harness'])
scope = {'_cf_source': data['program'], '_cf_input': data['input']}
exec(compile(ast.Module(body=tree.body[:-1], type_ignores=[]), '<runner>', 'exec'), scope)
result = eval(compile(ast.Expression(tree.body[-1].value), '<runner>', 'eval'), scope)
print(json.dumps(result))`;
  const result = spawnSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['-c', driver], {
    input: JSON.stringify({ harness: pythonHarness, program, input }), encoding: 'utf8', maxBuffer: 2 * 1024 * 1024,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('preserves UTF-8 split across writes', () => {
  const output = new BoundedOutput();
  const bytes = new TextEncoder().encode('héllo 🌍');
  for (const byte of bytes) output.write(Uint8Array.of(byte));
  assert.equal(output.text(), 'héllo 🌍');
  assert.equal(output.truncated, false);
});

test('caps output at 256 KiB and marks discarded bytes', () => {
  const output = new BoundedOutput();
  output.write(new Uint8Array(262144).fill(120));
  assert.equal(output.truncated, false);
  output.write(Uint8Array.of(121));
  assert.equal(output.truncated, true);
  assert.equal(output.text(), 'x'.repeat(262144));
});

test('Python captures stderr without treating it as a failed execution', () => {
  assert.deepEqual(runPython('import sys\nprint(input())\nprint("note", file=sys.stderr)', 'héllo\n'), ['héllo\n', 'note\n', 0]);
  const [, error, exit] = runPython('raise ValueError("fixture")');
  assert.equal(exit, 1);
  assert.match(error, /ValueError: fixture/);
});

test('Python caps text and binary output', () => {
  const [stdout, stderr, exit] = runPython('import sys\nsys.stdout.buffer.write(b"x" * 300000)');
  assert.equal(stdout.length, 262144);
  assert.match(stderr, /Output exceeded/);
  assert.equal(exit, 1);
});
