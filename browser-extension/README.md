# CF Tracker Codeforces Companion

The companion loads public problem statements and sends solutions through the Codeforces session already open in Chrome or Edge. It never reads or stores browser cookies and does not ask for a Codeforces password. For statement requests, the browser sends its Codeforces cookies only to `codeforces.com`; statement HTML goes to the tracker page, where it is sanitized before display. User code and Codeforces credentials are never sent to the tracker backend. Before using the tracker integration, the user grants the extension access to the exact tracker origin from the toolbar popup. Its content script runs only on contest submission and submission result pages.

## Install for local development

1. Open `chrome://extensions` or `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `browser-extension` folder.
4. Open the deployed tracker (or `http://localhost:5173`) and sign in to Codeforces in the same browser.
5. Open the companion extension popup and select **Enable on this site**. The browser requests permission for only that origin. Refresh the tracker tab.

After updating an existing unpacked install, open the extensions page and click **Reload** for the companion, then refresh the tracker tab. The updated extension needs permission to fetch public statement pages from `codeforces.com`.

The extension stores the currently submitted source in `chrome.storage.session` until Codeforces responds. It deletes that data when the submission result arrives, the submission tab closes, or Codeforces rejects the form. Statement requests are fetched on demand and are not stored by the extension. Browser session storage is cleared when the browser session ends.

Only standard public contest problems are supported. Gym, group, private, and custom contests are outside this bridge.
