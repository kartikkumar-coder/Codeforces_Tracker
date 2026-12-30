export const DEFAULT_PUBLIC_SITE_ORIGIN = 'https://cf-tracker.spike-python.workers.dev';

/** Require an HTTPS origin so generated URLs cannot contain paths or credentials. */
export function publicSiteOrigin(value = DEFAULT_PUBLIC_SITE_ORIGIN) {
  if (typeof value !== 'string' || !/^https:\/\/[^/?#\\\s]+\/?$/i.test(value)) {
    throw new Error('PUBLIC_SITE_ORIGIN must be an HTTPS origin.');
  }
  let url;
  try { url = new URL(value); } catch { throw new Error('PUBLIC_SITE_ORIGIN must be an HTTPS origin.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PUBLIC_SITE_ORIGIN must be an HTTPS origin.');
  }
  return url.origin;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

/** Headers for the public home and non-indexable interactive workspace routes. */
export function publicSiteHeaders(origin, workspacePaths) {
  const canonical = publicSiteOrigin(origin);
  const paths = [...new Set([...workspacePaths, '/reset-password'])];
  if (paths.some(path => !/^\/[a-z][a-z0-9-]*$/.test(path))) {
    throw new Error('Workspace paths must be single lowercase path segments.');
  }
  const rules = paths.flatMap(path => [path, path + '/']);
  return `\n/\n  Link: <${canonical}/>; rel="canonical"\n` +
    [...rules, '/solve/*'].map(path => `\n${path}\n  X-Robots-Tag: noindex\n`).join('');
}
