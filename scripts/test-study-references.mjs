import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = mkdtempSync(join(tmpdir(), 'cf-study-references-'));
const binary = join(directory, process.platform === 'win32' ? 'tests.exe' : 'tests');
const source = fileURLToPath(new URL('./study-reference-tests.cpp', import.meta.url));
try {
  execFileSync(process.env.CXX || 'g++', [
    '-std=c++17', '-O2', '-Wall', '-Wextra', '-Werror',
    ...(process.env.CF_CHECK_UNDEFINED_BEHAVIOR === '1' ? ['-fsanitize=undefined', '-fno-sanitize-recover=all'] : []),
    source, '-o', binary,
  ], { stdio: 'inherit' });
  execFileSync(binary, [], { stdio: 'inherit' });
} finally {
  if (existsSync(binary)) unlinkSync(binary);
  rmdirSync(directory);
}
