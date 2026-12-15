(() => {
  if (window.__cfTrackerCompanionBridgeInstalled) return;
  window.__cfTrackerCompanionBridgeInstalled = true;

  const APP_SOURCE = 'cf-tracker-web';
  const EXTENSION_SOURCE = 'cf-tracker-companion';

  function reply(message) {
    window.postMessage({ ...message, source: EXTENSION_SOURCE }, window.location.origin);
  }

  function validSubmission(message) {
    return Number.isSafeInteger(message.contestId)
      && message.contestId > 0
      && typeof message.index === 'string'
      && /^[A-Z][0-9]{0,2}$/.test(message.index)
      && ['cpp17', 'python3', 'java17'].includes(message.language)
      && typeof message.sourceCode === 'string'
      && message.sourceCode.length > 0
      && message.sourceCode.length <= 100_000
      && typeof message.expectedHandle === 'string'
      && typeof message.requestId === 'string'
      && /^[a-f0-9-]{20,64}$/i.test(message.requestId);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = event.data;
    if (!message || message.source !== APP_SOURCE) return;

    if (message.type === 'extension-probe') {
      chrome.runtime.sendMessage({ type: 'probe' }, (response) => {
        reply({
          type: 'extension-status',
          requestId: message.requestId,
          statementFetch: Boolean(response?.capabilities?.includes('statement-fetch')),
        });
      });
      return;
    }

    if (message.type === 'extension-fetch-statement') {
      if (!/^[a-f0-9-]{20,64}$/i.test(message.requestId || '')
        || !Number.isSafeInteger(message.contestId)
        || message.contestId <= 0
        || typeof message.index !== 'string'
        || !/^[A-Z][0-9]{0,2}$/.test(message.index)) {
        reply({ type: 'statement-error', requestId: message.requestId, message: 'The public statement request is invalid.' });
        return;
      }
      chrome.runtime.sendMessage({
        type: 'fetch-problem-statement',
        requestId: message.requestId,
        contestId: message.contestId,
        index: message.index,
      }, (response) => {
        if (chrome.runtime.lastError) {
          reply({ type: 'statement-error', requestId: message.requestId, message: 'The companion background service did not respond.' });
        } else if (!response?.ok || typeof response.html !== 'string') {
          reply({ type: 'statement-error', requestId: message.requestId, message: response?.error || 'The Codeforces statement could not be fetched.' });
        } else {
          reply({ type: 'statement-result', requestId: message.requestId, html: response.html });
        }
      });
      return;
    }

    if (message.type !== 'extension-submit' || !validSubmission(message)) return;
    const submission = {
      requestId: message.requestId,
      contestId: message.contestId,
      index: message.index,
      language: message.language,
      source: message.sourceCode,
      expectedHandle: message.expectedHandle,
    };
    chrome.runtime.sendMessage({ type: 'queue-submission', submission }, (response) => {
      if (chrome.runtime.lastError) {
        reply({ type: 'submission-error', requestId: message.requestId, message: 'The companion background service did not respond. Reload the extension and try again.' });
        return;
      }
      if (!response?.ok) {
        reply({ type: 'submission-error', requestId: message.requestId, message: response?.error || 'The companion could not open Codeforces.' });
        return;
      }
      reply({ type: 'submission-queued', requestId: message.requestId });
    });
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'submission-status') reply({ ...message, type: message.statusType });
  });
})();
