// Generate standalone, JavaScript-free public lesson pages after the Vite build.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { escapeHtml, publicSiteOrigin, publicSiteHeaders } from './public-topics-config.mjs';

const origin = publicSiteOrigin(process.env.PUBLIC_SITE_ORIGIN || undefined);
const dist = resolve('dist');
const server = await createServer({
  configFile: false,
  appType: 'custom',
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  const { PublicTopicSite } = await server.ssrLoadModule('/src/features/public/topics/PublicTopicSite.tsx');
  const { parseTopicRoute, topicMetadata, publicTopic, topicPath } = await server.ssrLoadModule('/src/features/public/topics/publicTopics.ts');
  const { PRACTICE_TOPICS } = await server.ssrLoadModule('/src/features/practice/model/curriculum.ts');
  const { PAGE_PATHS } = await server.ssrLoadModule('/src/app/navigation.ts');
  const ids = new Set();
  for (const topic of PRACTICE_TOPICS) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(topic.id) || ids.has(topic.id) || !publicTopic(topic.id)) {
      throw new Error(`Invalid or incomplete public topic: ${topic.id}`);
    }
    ids.add(topic.id);
  }
  for (const topic of PRACTICE_TOPICS) {
    if (topic.prerequisites.some(id => !ids.has(id))) throw new Error(`Unknown prerequisite for ${topic.id}`);
  }
  const paths = ['/topics/', ...PRACTICE_TOPICS.map(topic => topicPath(topic.id))];
  for (const path of paths) {
    const route = parseTopicRoute(path);
    if (!route || route.kind === 'missing') throw new Error(`Invalid topic path: ${path}`);
    const metadata = topicMetadata(route);
    const body = renderToStaticMarkup(createElement(PublicTopicSite, { pathname: path }));
    const html = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<title>${escapeHtml(metadata.title)}</title><meta name="description" content="${escapeHtml(metadata.description)}">` +
      `<link rel="canonical" href="${escapeHtml(origin + path)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml">` +
      `<link rel="stylesheet" href="/topic-pages.css"></head><body>${body}</body></html>\n`;
    const directory = join(dist, ...path.split('/').filter(Boolean));
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'index.html'), html, 'utf8');
  }
  // Only list the home page and independently generated public lesson pages.
  const sitemapPaths = ['/', ...paths];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    sitemapPaths.map(path => `  <url><loc>${escapeHtml(origin + path)}</loc></url>`).join('\n') + `\n</urlset>\n`;
  await writeFile(join(dist, 'sitemap.xml'), sitemap, 'utf8');
  // Allow crawlers to read the noindex headers on interactive pages.
  const robots = `User-agent: *\nAllow: /\nDisallow: /api/\n` +
    `Disallow: /reset-password\nSitemap: ${origin}/sitemap.xml\n`;
  await writeFile(join(dist, 'robots.txt'), robots, 'utf8');
  // Serve known SPA routes from static assets without sending all page views
  // through the Worker. Unknown paths receive the platform's 404 page.
  const appPaths = [...new Set([...Object.values(PAGE_PATHS), '/reset-password'])].filter(path => path !== '/');
  const rewrites = appPaths.flatMap(path => [
    `${path} / 200`, `${path}/ / 200`,
  ]);
  rewrites.push('/solve/:contest/:index / 200', '/solve/:contest/:index/ / 200');
  await writeFile(join(dist, '_redirects'), rewrites.join('\n') + '\n', 'utf8');
  const workspacePaths = Object.entries(PAGE_PATHS)
    .filter(([page]) => !['search', 'pricing', 'privacy', 'support'].includes(page))
    .map(([, path]) => path);
  const baseHeaders = await readFile(resolve('public/_headers'), 'utf8');
  await writeFile(join(dist, '_headers'), baseHeaders + publicSiteHeaders(origin, workspacePaths), 'utf8');
  console.log(`Generated ${paths.length} public topic pages and ${sitemapPaths.length} sitemap URLs.`);
} finally {
  await server.close();
}
