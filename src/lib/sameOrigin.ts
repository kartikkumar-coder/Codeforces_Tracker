interface RequestLocation {
  url?: string;
  baseURL?: string;
}

const ABSOLUTE_URL = /^https?:\/\//i;

/**
 * The session cookie is `HttpOnly`, so the browser has to send it for us. That
 * is safe for a same-origin request and unsafe for a cross-origin one, so
 * credentials ride along with same-origin calls only.
 */
export function isSameOriginRequest(location: RequestLocation): boolean {
  if (typeof window === 'undefined') return false;
  const url = location.url ?? '';
  const baseURL = location.baseURL ?? '';
  if (!ABSOLUTE_URL.test(url) && !ABSOLUTE_URL.test(baseURL)) return true;
  try {
    const target = ABSOLUTE_URL.test(url)
      ? url
      : `${baseURL.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;
    return new URL(target, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}
