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
