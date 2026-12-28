# CF Tracker Codeforces Companion

This companion is optional. Practice, statement viewing, and local tests work without it. Install it only if you want to submit solutions to Codeforces from the tracker and see official verdicts in your tracked submissions. It uses the Codeforces session already open in Chrome or Edge, never reads or stores browser cookies, and does not ask for a Codeforces password. Source code is sent to Codeforces only after you confirm a submission; it is never sent to the tracker backend. Before use, grant the extension access to this tracker origin from its toolbar popup.

## Install for local development

1. Open `chrome://extensions` or `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `browser-extension` folder.
4. Open the deployed tracker (or `http://localhost:5173`) and sign in to Codeforces in the same browser.
5. Open the companion extension popup and select **Enable on this site**. The browser requests permission for only that origin. Refresh the tracker tab.

After updating an existing unpacked install, open the extensions page and click Reload for the companion, then refresh the tracker tab. Public statements and local tests in the tracker do not depend on the extension.

To remove tracker access, open the popup and select **Remove access for** the saved site. Refresh open tracker tabs afterwards. You can also manage site permissions or uninstall the companion from the browser's extension settings. Removing access does not cancel a submission already sent to Codeforces. Check its status on Codeforces before retrying.

The extension stores the submitted source in chrome.storage.session only while Codeforces processes the submission. It deletes that data when the submission result arrives, the submission tab closes, or Codeforces rejects the form. Browser session storage is cleared when the browser session ends.

Only standard public contest problems are supported. Gym, group, private, and custom contests are outside this bridge.
