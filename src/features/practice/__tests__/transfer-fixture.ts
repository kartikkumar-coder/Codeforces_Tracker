import { vi } from 'vitest';

/** Give the shared storage mocks browser-like behavior for transfer tests. */
export function installTransferStorage() {
  const values = new Map<string, string>();
  vi.mocked(window.localStorage.getItem).mockImplementation(key => values.get(key) ?? null);
  vi.mocked(window.localStorage.setItem).mockImplementation((key, value) => { values.set(key, value); });
  vi.mocked(window.localStorage.removeItem).mockImplementation(key => { values.delete(key); });
  vi.mocked(window.localStorage.clear).mockImplementation(() => { values.clear(); });
}
