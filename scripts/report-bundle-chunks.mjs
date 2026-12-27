// Build in memory and show which modules contribute to large JavaScript chunks.
import { build } from 'vite';
import { gzipSync } from 'node:zlib';

function moduleGroup(id) {
  const normalized = id.replaceAll('\\', '/');
  const marker = '/node_modules/';
  const position = normalized.lastIndexOf(marker);
  if (position < 0) {
    const source = normalized.match(/\/src\/(features\/[^/]+|app|shared)\//);
    return source ? 'src/' + source[1] : 'other application modules';
  }
  const parts = normalized.slice(position + marker.length).split('/');
  return parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

await build({
  logLevel: 'error',
  build: { write: false },
  plugins: [{
    name: 'report-large-chunks',
    enforce: 'post',
    generateBundle: { order: 'post', handler(_options, bundle) {
      // Count each statically imported chunk once. Dynamic imports are deliberately
      // excluded because they are fetched when their route is opened.
      const staticClosure = (entry) => {
        const visited = new Set();
        const visit = (chunk) => {
          if (!chunk || chunk.type !== 'chunk' || visited.has(chunk.fileName)) return;
          visited.add(chunk.fileName);
          for (const name of chunk.imports) visit(bundle[name]);
        };
        visit(entry);
        const chunks = [...visited].map((name) => bundle[name]);
        return { chunks: chunks.length,
          bytes: chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0),
          gzipBytes: chunks.reduce((sum, chunk) => sum + gzipSync(chunk.code).length, 0) };
      };
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk' || (!chunk.isEntry && Buffer.byteLength(chunk.code) < 500_000)) continue;
        const groups = new Map();
        for (const [id, module] of Object.entries(chunk.modules)) {
          const group = moduleGroup(id);
          groups.set(group, (groups.get(group) ?? 0) + module.renderedLength);
        }
        const largest = [...groups].sort((a, b) => b[1] - a[1]).slice(0, 10);
        console.log(JSON.stringify({ chunk: chunk.fileName, bytes: Buffer.byteLength(chunk.code),
          gzipBytes: gzipSync(chunk.code).length, entry: chunk.isEntry,
          ...(chunk.isEntry ? { initialStaticClosure: staticClosure(chunk) } : {}),
          staticImports: chunk.imports.length, renderedModuleBytes: largest }, null, 2));
      }
    } },
  }],
});
