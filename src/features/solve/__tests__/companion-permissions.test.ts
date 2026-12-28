import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';

describe('companion site permission removal', () => {
  it('revokes background authorization before removing the site permission', async () => {
    document.body.innerHTML = '<p id="origin"></p><button id="enable" disabled></button><button id="disable" hidden></button><p id="status"></p>';
    let origin: string | undefined = 'https://tracker.example';
    const actions: string[] = [];
    const chrome = {
      tabs: { query: vi.fn((_query: unknown, callback: (tabs: unknown[]) => void) => callback([{ url: 'https://codeforces.com/' }])) },
      storage: { local: {
        get: vi.fn(async () => ({ cfTrackerAllowedOrigin: origin })),
        remove: vi.fn(async () => { actions.push('authorize removed'); origin = undefined; }),
      } },
      scripting: { unregisterContentScripts: vi.fn(async () => { actions.push('script removed'); }) },
      permissions: { remove: vi.fn(async () => { actions.push('permission removed'); return true; }) },
    };
    runInNewContext(readFileSync('browser-extension/popup.js', 'utf8'), { chrome, document, URL });
    const button = document.querySelector<HTMLButtonElement>('#disable')!;
    await waitFor(() => expect(button.hidden).toBe(false));
    button.click();
    await waitFor(() => expect(document.querySelector('#status')?.textContent).toContain('Tracker access removed'));
    expect(actions).toEqual(['authorize removed', 'script removed', 'permission removed']);
    expect(chrome.permissions.remove).toHaveBeenCalledWith({ origins: ['https://tracker.example/*'] });
    expect(button.hidden).toBe(true);
    document.body.innerHTML = '';
  });
});
