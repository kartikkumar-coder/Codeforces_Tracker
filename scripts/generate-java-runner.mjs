// Compile the small in-memory Java helper only when explicitly regenerating.
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const source = new URL('./java/CompileRunner.java', import.meta.url);
const template = new URL('./java/worker-template.js', import.meta.url);
const manifest = new URL('./java/compile-runner-classes.json', import.meta.url);
const destination = new URL('../public/java-runner.worker.js', import.meta.url);
const normalize = text => text.replace(/\r\n/g, '\n');
const sourceHash = createHash('sha256').update(normalize(await readFile(source, 'utf8'))).digest('hex');
const check = process.argv.includes('--check');
const render = process.argv.includes('--render');
let data;

if (check || render) {
  data = JSON.parse(await readFile(manifest, 'utf8'));
} else {
  const directory = await mkdtemp(join(tmpdir(), 'cf-java-helper-'));
  try {
    const result = spawnSync('javac', ['--release', '17', '-g:none', '-d', directory, fileURLToPath(source)],
      { encoding: 'utf8', shell: false });
    if (result.error || result.status !== 0) throw Error(result.error?.message || result.stderr || 'javac failed.');
    const names = (await readdir(directory)).sort();
    const classes = {};
    for (const name of names) {
      if (!/^CompileRunner(?:\$[\w]+)*\.class$/.test(name)) throw Error('Unexpected compiler output.');
      classes[name] = (await readFile(join(directory, name))).toString('base64');
    }
    data = { sourceHash, classes };
  } finally {
    // This directory was created exclusively for javac above.
    for (const name of await readdir(directory)) {
      if (/^CompileRunner(?:\$[\w]+)*\.class$/.test(name)) await rm(join(directory, name));
    }
    await rmdir(directory);
  }
}

if (data.sourceHash !== sourceHash || !data.classes?.['CompileRunner.class']) {
  throw Error('Java helper changed. Run npm run generate:java-runner with JDK 17 or newer.');
}
for (const [name, encoded] of Object.entries(data.classes)) {
  const bytes = Buffer.from(encoded, 'base64');
  if (!/^CompileRunner(?:\$[\w]+)*\.class$/.test(name) || bytes.length < 8 ||
      bytes.readUInt32BE(0) !== 0xcafebabe || bytes.readUInt16BE(6) !== 61) {
    throw Error('Invalid Java 17 helper class.');
  }
}
const worker = normalize(await readFile(template, 'utf8')).replace('__COMPILED_CLASSES__', JSON.stringify(data.classes));
if (check) {
  if (normalize(await readFile(destination, 'utf8')) !== worker) {
    throw Error('Java worker is out of date. Run npm run generate:java-runner.');
  }
} else {
  if (!render) await writeFile(manifest, JSON.stringify(data, null, 2) + '\n');
  await writeFile(destination, worker);
}
