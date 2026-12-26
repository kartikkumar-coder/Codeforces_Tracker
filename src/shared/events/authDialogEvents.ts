const OPEN_AUTH_EVENT = 'cf-tracker:open-auth';

export function openAuthDialog(): void {
  window.dispatchEvent(new CustomEvent(OPEN_AUTH_EVENT));
}

export function onOpenAuthDialog(listener: () => void): () => void {
  window.addEventListener(OPEN_AUTH_EVENT, listener);
  return () => window.removeEventListener(OPEN_AUTH_EVENT, listener);
}
