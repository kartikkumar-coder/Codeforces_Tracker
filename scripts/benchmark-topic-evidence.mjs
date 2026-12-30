import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom',
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { PRACTICE_TOPICS: topics } = await server.ssrLoadModule('/src/features/practice/model/curriculum.ts');
  const { getTopicMastery, indexTopicSubmissions, latestTopicAcceptance } = await server.ssrLoadModule('/src/features/practice/model/learning.ts');
  const rows = Array.from({ length: 10_000 }, (_, i) => ({
    id: i + 1, contestId: 10000 + i, creationTimeSeconds: i + 1, verdict: i % 3 ? 'OK' : 'WRONG_ANSWER',
    problem: { contestId: 10000 + i, index: 'A', type: 'PROGRAMMING', rating: 800 + i % 15 * 100,
      tags: [...topics[i % topics.length].tags, ...topics[(i * 7) % topics.length].tags] },
  }));
  const calculate = indexed => {
    const evidence = indexed ? indexTopicSubmissions(rows) : null;
    return topics.map(topic => {
      const history = evidence ? evidence.get(topic.id) ?? [] : rows;
      return [getTopicMastery(topic, history), latestTopicAcceptance(topic, history)];
    });
  };
  const expected = JSON.stringify(calculate(false));
  if (JSON.stringify(calculate(true)) !== expected) throw new Error('Evidence differs');
  const times = { repeated: [], indexed: [] };
  for (let i = 0; i < 7; i++) {
    for (const indexed of i % 2 ? [true, false] : [false, true]) {
      const start = performance.now();
      calculate(indexed);
      times[indexed ? 'indexed' : 'repeated'].push(performance.now() - start);
    }
  }
  const median = values => Math.round(values.sort((a, b) => a - b)[Math.floor(values.length / 2)] * 10) / 10;
  console.log(JSON.stringify({ submissions: rows.length, topics: topics.length, trials: 7,
    medianMs: { repeated: median(times.repeated), indexed: median(times.indexed) }, identical: true }, null, 2));
} finally {
  await server.close();
}
