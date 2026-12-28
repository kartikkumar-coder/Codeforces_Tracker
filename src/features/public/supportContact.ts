/** Accept the same restricted public mailbox syntax as the support endpoint. */
export function isPublicSupportEmail(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 254 || /[^A-Za-z0-9_+.@-]/.test(value)) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  const labels = domain.split('.');
  return local.length >= 1 && local.length <= 64
    && /^[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*$/.test(local)
    && labels.length >= 2
    && labels.every(label => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))
    && /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/i.test(labels[labels.length - 1]);
}

export async function loadSupportEmail(signal: AbortSignal): Promise<string | null> {
  const response = await fetch('/api/support', { signal, credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw new Error('Support contact unavailable');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('email' in body)) throw new Error('Invalid support contact');
  if (body.email === null) return null;
  if (!isPublicSupportEmail(body.email)) throw new Error('Invalid support contact');
  return body.email;
}
