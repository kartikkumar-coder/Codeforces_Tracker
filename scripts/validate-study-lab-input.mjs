import assert from 'node:assert/strict';

/** Check the public input contract before passing a fixture to the C++ reference. */
export function validateStudyLabInput(topic, input) {
  const tokens = input.trim().split(/\s+/);
  let index = 0;
  const word = () => {
    assert.ok(index < tokens.length, 'missing input token');
    return tokens[index++];
  };
  const int = (lo, hi) => {
    const value = word();
    assert.match(value, /^-?\d+$/, 'expected integer');
    const n = Number(value);
    assert.ok(Number.isSafeInteger(n) && n >= lo && n <= hi, `integer outside [${lo}, ${hi}]`);
    return n;
  };
  const repeat = (count, action) => { for (let i = 0; i < count; i++) action(i); };
  const values = (count, lo = -1e9, hi = 1e9) => repeat(count, () => int(lo, hi));
  const range = n => { const l = int(0, n); int(l, n); };
  const vertex = n => int(1, n);

  switch (topic) {
    case 'implementation': {
      const n = int(0, 200000);
      repeat(n, () => { int(0, 1e9); assert.ok(['R', 'D'].includes(word())); int(0, 1e9); });
      break;
    }
    case 'brute-force': { const n = int(0, 36); int(-1e9, 1e9); values(n); break; }
    case 'sorting': { const n = int(0, 200000); values(n); break; }
    case 'prefix-sums': {
      const n = int(1, 200000), q = int(0, 200000);
      values(n); repeat(q, () => { range(n); int(-1e9, 1e9); }); break;
    }
    case 'two-pointers': { const n = int(0, 200000); int(0, 1e15); values(n, 0, 1e9); break; }
    case 'binary-search': { const n = int(1, 200000); int(1, 200000); values(n, 1, 1e9); break; }
    case 'greedy': {
      const n = int(0, 200000);
      repeat(n, () => { const start = int(0, 1e9); int(start + 1, 1e9); }); break;
    }
    case 'data-structures': { const n = int(1, 200000); int(1, n); values(n); break; }
    case 'backtracking': { const n = int(0, 100); int(0, 10000); values(n, 0, 10000); break; }
    case 'number-theory': { int(-1e9, 1e9); int(2, 1e9); break; }
    case 'strings': {
      for (let i = 0; i < 2; i++) assert.match(word(), /^[a-z]{1,200000}$/); break;
    }
    case 'graphs': {
      const n = int(1, 200000), m = int(0, 200000);
      repeat(m, () => { vertex(n); vertex(n); }); break;
    }
    case 'trees': {
      const n = int(1, 200000), q = int(0, 200000), parent = Array.from({ length: n + 1 }, (_, i) => i);
      const root = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
      repeat(n - 1, () => {
        const a = root(vertex(n)), b = root(vertex(n));
        assert.notEqual(a, b, 'edges must form a tree'); parent[a] = b;
      });
      repeat(q, () => { vertex(n); vertex(n); }); break;
    }
    case 'shortest-paths': {
      const n = int(1, 1000), m = int(0, 5000); vertex(n);
      repeat(m, () => { vertex(n); vertex(n); int(-1e9, 1e9); }); break;
    }
    case 'dsu': {
      const n = int(1, 200000), q = int(0, 200000), added = new Set(), active = new Set();
      repeat(q, () => {
        const op = word();
        if (op === '+') {
          const id = int(1, 1e9); assert.ok(!added.has(id), 'duplicate edge ID');
          added.add(id); active.add(id); vertex(n); vertex(n);
        } else if (op === '-') {
          const id = int(1, 1e9); assert.ok(active.delete(id), 'removal of inactive edge');
        } else { assert.equal(op, '?'); vertex(n); vertex(n); }
      }); break;
    }
    case 'dp': { const n = int(1, 200); values(n, 1, 1e9); break; }
    case 'bitmasks': { const n = int(0, 16); values(2 ** n); break; }
    case 'combinatorics': { int(0, 1e12); const k = int(1, 16); values(k, 1, 1e12); break; }
    case 'segment-tree': {
      const n = int(1, 200000), q = int(0, 200000); values(n, -10000, 10000);
      repeat(q, () => {
        const op = word(); assert.ok(op === '+' || op === '?'); range(n);
        if (op === '+') int(-10000, 10000);
      }); break;
    }
    case 'divide-conquer': {
      const n = int(2, 200000); repeat(n, () => { int(-1e9, 1e9); int(-1e9, 1e9); }); break;
    }
    default: assert.fail(`Unknown lab topic ${topic}`);
  }
  assert.equal(index, tokens.length, 'unexpected trailing input');
}
