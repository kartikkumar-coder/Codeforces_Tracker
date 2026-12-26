// Build in memory and show which modules contribute to large JavaScript chunks.
import { build } from 'vite';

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
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk' || Buffer.byteLength(chunk.code) < 500_000) continue;
        const groups = new Map();
        for (const [id, module] of Object.entries(chunk.modules)) {
          const group = moduleGroup(id);
          groups.set(group, (groups.get(group) ?? 0) + module.renderedLength);
        }
        const largest = [...groups].sort((a, b) => b[1] - a[1]).slice(0, 10);
        console.log(JSON.stringify({ chunk: chunk.fileName, bytes: Buffer.byteLength(chunk.code),
          entry: chunk.isEntry, staticImports: chunk.imports.length, renderedModuleBytes: largest }, null, 2));
      }
    },
  }],
});
