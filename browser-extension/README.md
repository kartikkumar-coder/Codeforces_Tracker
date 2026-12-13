# CF Tracker Codeforces Companion

The companion sends a solution through the Codeforces session already open in Chrome or Edge. It never requests or reads browser cookies and does not ask for a Codeforces password. Before using the tracker integration, the user grants the extension access to the exact tracker origin from the toolbar popup. The browser grants Codeforces site access so the extension can open and track a submission; its content script runs only on contest submission and submission result pages.

## Install for local development

1. Open `chrome://extensions` or `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `browser-extension` folder.
4. Open the deployed tracker (or `http://localhost:5173`) and sign in to Codeforces in the same browser.
5. Open the companion extension popup and select **Enable on this site**. The browser requests permission for only that origin. Refresh the tracker tab.

The extension stores the currently submitted source in `chrome.storage.session` until Codeforces responds. It deletes that data when the submission result arrives, the submission tab closes, or Codeforces rejects the form. Browser session storage is cleared when the browser session ends.

Only standard public contest problems are supported. Gym, group, private, and custom contests are outside this bridge.
