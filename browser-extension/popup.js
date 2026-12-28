const originLabel = document.querySelector('#origin');
const enableButton = document.querySelector('#enable');
const disableButton = document.querySelector('#disable');
const statusLabel = document.querySelector('#status');
const BRIDGE_ID = 'cf-tracker-active-site-bridge';

let activeOrigin = '';
let allowedOrigin = '';

function getAllowedOrigin(urlValue) {
  try {
    const url = new URL(urlValue);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
      if (url.hostname !== 'codeforces.com' && !url.hostname.endsWith('.codeforces.com')) return url.origin;
    }
  } catch { /* Browser-internal pages do not have a site origin to grant. */ }
  return '';
}

async function showAllowedOrigin() {
  const stored = await chrome.storage.local.get('cfTrackerAllowedOrigin');
  allowedOrigin = getAllowedOrigin(stored.cfTrackerAllowedOrigin || '');
  disableButton.hidden = !allowedOrigin;
  disableButton.textContent = allowedOrigin ? 'Remove access for ' + allowedOrigin : 'Remove tracker site access';
}

void showAllowedOrigin().catch(() => {
  statusLabel.textContent = 'Could not read saved tracker access. Open extension settings to manage permissions.';
});

disableButton.addEventListener('click', async () => {
  if (!allowedOrigin) return;
  const origin = allowedOrigin;
  disableButton.disabled = true;
  enableButton.disabled = true;
  try {
    // Revoke the background service's authorization before removing the script.
    await chrome.storage.local.remove('cfTrackerAllowedOrigin');
    await chrome.scripting.unregisterContentScripts({ ids: [BRIDGE_ID] }).catch(() => {});
    const removed = await chrome.permissions.remove({ origins: [`${origin}/*`] });
    statusLabel.textContent = removed ? 'Tracker access removed. Refresh any open tracker tabs.'
      : 'Tracker access disabled. Check extension settings to remove the site permission.';
    await showAllowedOrigin();
    if (activeOrigin) enableButton.textContent = 'Enable on this site';
  } catch {
    statusLabel.textContent = 'Could not finish removing access. Check extension settings for remaining permissions.';
  } finally {
    disableButton.disabled = false;
    enableButton.disabled = !activeOrigin;
  }
});

chrome.tabs.query({ active: true, currentWindow: true }, async ([tab]) => {
  activeOrigin = getAllowedOrigin(tab?.url || '');
  if (!activeOrigin) {
    originLabel.textContent = 'Open the tracker site first.';
    return;
  }
  originLabel.textContent = activeOrigin;
  enableButton.disabled = false;
  const granted = await chrome.permissions.contains({ origins: [`${activeOrigin}/*`] });
  enableButton.textContent = granted ? 'Refresh access for this site' : 'Enable on this site';
});

enableButton.addEventListener('click', async () => {
  if (!activeOrigin) return;
  enableButton.disabled = true;
  statusLabel.textContent = 'Requesting access for this origin…';
  const granted = await chrome.permissions.request({ origins: [`${activeOrigin}/*`] });
  if (!granted) {
    statusLabel.textContent = 'Access was not granted.';
    enableButton.disabled = false;
    return;
  }
  try {
    const previousOrigin = allowedOrigin;
    await chrome.scripting.unregisterContentScripts({ ids: [BRIDGE_ID] }).catch(() => {});
    await chrome.scripting.registerContentScripts([{
      id: BRIDGE_ID,
      matches: [`${activeOrigin}/*`],
      js: ['app-bridge.js'],
      runAt: 'document_start',
      persistAcrossSessions: true,
    }]);
    await chrome.storage.local.set({ cfTrackerAllowedOrigin: activeOrigin });
    await showAllowedOrigin();
    if (previousOrigin && previousOrigin !== activeOrigin) {
      await chrome.permissions.remove({ origins: [`${previousOrigin}/*`] }).catch(() => false);
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id !== undefined) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['app-bridge.js'] });
    statusLabel.textContent = 'Enabled for this site. Refresh the tracker tab if the button is not detected.';
    enableButton.textContent = 'Enabled';
  } catch (error) {
    statusLabel.textContent = error instanceof Error ? error.message : 'Could not enable this site.';
    enableButton.disabled = false;
  }
});
