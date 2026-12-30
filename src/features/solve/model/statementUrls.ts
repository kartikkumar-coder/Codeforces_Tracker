/** Accept only ordinary HTTPS Codeforces links for statement content. */
export function safeStatementUrl(value: string, baseUrl = 'https://codeforces.com'): string | null {
  if (!value || Array.from(value).some(char => char === '\\' || char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return null;
  try {
    const url = new URL(value, baseUrl);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port
      || (host !== 'codeforces.com' && !host.endsWith('.codeforces.com'))) return null;
    return url.href;
  } catch {
    return null;
  }
}
