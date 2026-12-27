import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, unlink, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const manifest = JSON.parse(await readFile(new URL('./java/compile-runner-classes.json', import.meta.url), 'utf8'));
const directory = await mkdtemp(join(tmpdir(), 'cf-java-test-'));
const names = Object.keys(manifest.classes);
for (const name of names) await writeFile(join(directory, name), Buffer.from(manifest.classes[name], 'base64'));
after(async () => {
  for (const name of names) await unlink(join(directory, name));
  await rmdir(directory);
});

function run(source, ...inputs) {
  const result = spawnSync('java', ['-cp', directory, 'CompileRunner', source, ...inputs],
    { encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split(/\r?\n/);
}

function parseCase(line) {
  const match = line.match(/^CF_TRACKER_CASE:(\d+):([01]):(\d+):([A-Za-z0-9+/=]*):([A-Za-z0-9+/=]*)$/);
  assert.ok(match, line.slice(0, 100));
  return { index: Number(match[1]), exit: Number(match[2]), duration: Number(match[3]),
    stdout: Buffer.from(match[4], 'base64').toString(), stderr: Buffer.from(match[5], 'base64').toString() };
}

test('compiles once and isolates static state and input for each case', () => {
  const lines = run('public class Main { static int count; public static void main(String[] args) throws Exception {' +
    'System.out.println(++count + ":" + new java.io.BufferedReader(new java.io.InputStreamReader(System.in)).readLine()); } }',
  'héllo\n', 'world\n');
  assert.equal(lines[0], 'CF_TRACKER_READY');
  assert.deepEqual(lines.slice(1).map(parseCase).map(({ index, exit, stdout, stderr }) => ({ index, exit, stdout, stderr })), [
    { index: 0, exit: 0, stdout: '1:héllo' + (process.platform === 'win32' ? '\r\n' : '\n'), stderr: '' },
    { index: 1, exit: 0, stdout: '1:world' + (process.platform === 'win32' ? '\r\n' : '\n'), stderr: '' },
  ]);
});

test('reports compilation and runtime errors', () => {
  const [failure] = run('public class Main { broken syntax }', '');
  assert.match(failure, /^CF_TRACKER_COMPILE_ERROR:/);
  const [, runtime] = run('public class Main { public static void main(String[] args) { throw new RuntimeException("fixture"); } }', '');
  const result = parseCase(runtime);
  assert.equal(result.exit, 1);
  assert.match(result.stderr, /fixture/);
});

test('caps output and marks truncation as an error', () => {
  const [, line] = run('public class Main { public static void main(String[] args) { System.out.print("x".repeat(300000)); } }', '');
  const result = parseCase(line);
  assert.equal(result.exit, 1);
  assert.equal(result.stdout.length, 262144);
  assert.match(result.stderr, /Output exceeded/);
});
