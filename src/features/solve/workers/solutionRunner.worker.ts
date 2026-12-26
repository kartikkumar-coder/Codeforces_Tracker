interface RunCase {
  id: string;
  input: string;
  expected: string;
}

interface RunMessage {
  type: 'run';
  language: 'cpp17' | 'python3';
  source: string;
  cases: RunCase[];
}

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/';
const BROWSERCC_BASE = 'https://cdn.jsdelivr.net/npm/browsercc@0.1.1/dist/';
const WASI_SHIM_URL = 'https://cdn.jsdelivr.net/npm/@bjorn3/browser_wasi_shim@0.4.2/dist/index.js';

function send(type: string, payload: Record<string, unknown>) {
  self.postMessage({ type, ...payload });
}

function decodeOutput(buffer: Uint8Array): string {
  return new TextDecoder().decode(buffer);
}

async function runCpp(source: string, cases: RunCase[]) {
  send('status', { message: 'Loading the C++17 compiler (first run downloads the toolchain)…' });
  const compilerUrl = `${BROWSERCC_BASE}index.js`;
  const compiler = await import(/* @vite-ignore */ compilerUrl) as {
    compile: (job: { source: string; fileName: string; flags: string[]; extraFiles?: Record<string, string | ArrayBuffer> }) => Promise<{ module: WebAssembly.Module | null; compileOutput: string }>;
  };
  const compatibilityHeader = `#pragma once
#include <algorithm>
#include <any>
#include <array>
#include <atomic>
#include <bitset>
#include <cassert>
#include <cctype>
#include <chrono>
#include <climits>
#include <cmath>
#include <complex>
#include <condition_variable>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <exception>
#include <forward_list>
#include <fstream>
#include <functional>
#include <future>
#include <iomanip>
#include <ios>
#include <iosfwd>
#include <iostream>
#include <iterator>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <mutex>
#include <new>
#include <numeric>
#include <optional>
#include <queue>
#include <random>
#include <regex>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <string>
#include <string_view>
#include <tuple>
#include <type_traits>
#include <typeindex>
#include <typeinfo>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <valarray>
#include <variant>
#include <vector>
`;
  const { module, compileOutput } = await compiler.compile({
    source,
    fileName: 'main.cpp',
    flags: ['-std=c++17', '-O2'],
    extraFiles: { '/include/c++/v1/bits/stdc++.h': compatibilityHeader },
  });
  if (!module) throw new Error(compileOutput || 'The C++17 compiler could not build this solution.');
  const wasiUrl = WASI_SHIM_URL;
  const wasiShim = await import(/* @vite-ignore */ wasiUrl) as {
    WASI: new (args: string[], env: string[], fds: unknown[]) => { wasiImport: WebAssembly.ModuleImports; start: (instance: WebAssembly.Instance) => number };
    File: new (data: Uint8Array) => unknown;
    OpenFile: new (file: unknown) => unknown;
    ConsoleStdout: new (write: (data: Uint8Array) => void) => unknown;
  };

  for (let index = 0; index < cases.length; index += 1) {
    const testCase = cases[index];
    const started = performance.now();
    const encodedInput = new TextEncoder().encode(testCase.input);
    let stdout = '';
    let stderr = '';
    const fds = [
      new wasiShim.OpenFile(new wasiShim.File(encodedInput)),
      new wasiShim.ConsoleStdout((data) => { stdout += decodeOutput(data); }),
      new wasiShim.ConsoleStdout((data) => { stderr += decodeOutput(data); }),
    ];
    const wasi = new wasiShim.WASI([], [], fds);
    const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
    let exitCode: number | null = null;
    try {
      exitCode = wasi.start(instance);
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      if (typeof code === 'number') exitCode = code;
      else stderr += error instanceof Error ? error.message : String(error);
    }
    send('case', {
      index: index + 1,
      result: { id: testCase.id, input: testCase.input, expected: testCase.expected, actual: stdout, stderr, exitCode, durationMs: Math.round(performance.now() - started) },
    });
  }
}

async function runPython(source: string, cases: RunCase[]) {
  send('status', { message: 'Loading Python 3 in this browser…' });
  const pyodideModuleUrl = `${PYODIDE_BASE}pyodide.mjs`;
  const pyodideModule = await import(/* @vite-ignore */ pyodideModuleUrl) as {
    loadPyodide: (options: { indexURL: string }) => Promise<{ globals: { set: (key: string, value: string) => void }; runPythonAsync: (code: string) => Promise<{ toJs: () => unknown[]; destroy: () => void }> }>
  };
  const pyodide = await pyodideModule.loadPyodide({ indexURL: PYODIDE_BASE });
  pyodide.globals.set('_cf_source', source);

  for (let index = 0; index < cases.length; index += 1) {
    const testCase = cases[index];
    pyodide.globals.set('_cf_input', testCase.input);
    const started = performance.now();
    const output = await pyodide.runPythonAsync(`
import io, sys, traceback
_cf_old_stdin, _cf_old_stdout = sys.stdin, sys.stdout
_cf_input_stream = io.TextIOWrapper(io.BytesIO(_cf_input.encode("utf-8")), encoding="utf-8")
_cf_stdout_bytes = io.BytesIO()
_cf_stdout = io.TextIOWrapper(_cf_stdout_bytes, encoding="utf-8")
_cf_error = ""
sys.stdin, sys.stdout = _cf_input_stream, _cf_stdout
try:
    exec(compile(_cf_source, "main.py", "exec"), {"__name__": "__main__"})
except BaseException:
    _cf_error = traceback.format_exc()
finally:
    _cf_stdout.flush()
    sys.stdin, sys.stdout = _cf_old_stdin, _cf_old_stdout
(_cf_stdout_bytes.getvalue().decode("utf-8", errors="replace"), _cf_error)
`);
    const [actual, stderr] = output.toJs() as [string, string];
    output.destroy();
    send('case', {
      index: index + 1,
      result: { id: testCase.id, input: testCase.input, expected: testCase.expected, actual, stderr, exitCode: stderr ? 1 : 0, durationMs: Math.round(performance.now() - started) },
    });
  }
}

self.addEventListener('message', (event: MessageEvent<RunMessage>) => {
  if (event.data?.type !== 'run') return;
  void (async () => {
    try {
      if (!event.data.cases.length) throw new Error('Add at least one sample or custom test first.');
      if (event.data.language === 'cpp17') await runCpp(event.data.source, event.data.cases);
      else await runPython(event.data.source, event.data.cases);
      send('complete', {});
    } catch (error) {
      send('error', { message: error instanceof Error ? error.message : String(error) });
    }
  })();
});
