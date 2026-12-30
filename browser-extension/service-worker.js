const STORAGE_PREFIX = 'cf-tracker-pending:';
const REQUEST_ID_PATTERN = /^[a-f0-9-]{20,64}$/i;

function pendingKey(requestId) {
  return `${STORAGE_PREFIX}${requestId}`;
}

function validSubmission(submission) {
  return Boolean(
    submission
    && Number.isSafeInteger(submission.contestId)
    && submission.contestId > 0
    && typeof submission.index === 'string'
    && /^[A-Z][0-9]{0,2}$/.test(submission.index)
    && ['cpp17', 'python3', 'java17'].includes(submission.language)
    && typeof submission.source === 'string'
    && submission.source.length > 0
    && submission.source.length <= 100_000
    && typeof submission.expectedHandle === 'string'
    && REQUEST_ID_PATTERN.test(submission.requestId)
  );
}

function validStatementRequest(message) {
  return Boolean(
    message
    && Number.isSafeInteger(message.contestId)
    && message.contestId > 0
    && typeof message.index === 'string'
    && /^[A-Z][0-9]{0,2}$/.test(message.index)
    && REQUEST_ID_PATTERN.test(message.requestId || '')
  );
}

async function isAllowedTrackerSender(sender) {
  const { cfTrackerAllowedOrigin } = await chrome.storage.local.get('cfTrackerAllowedOrigin');
  if (typeof cfTrackerAllowedOrigin !== 'string' || typeof sender.url !== 'string') return false;
  try {
    return new URL(sender.url).origin === cfTrackerAllowedOrigin;
  } catch {
    return false;
  }
}

async function readBoundedStatement(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 3_000_000) {
        await reader.cancel().catch(() => {});
        throw new Error('The Codeforces statement response is too large.');
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    reader.releaseLock();
  }
}

async function fetchPublicStatement(contestId, index) {
  const url = `https://codeforces.com/problemset/problem/${contestId}/${index}?locale=en`;
  const response = await fetch(url, {
    credentials: 'include',
    headers: { Accept: 'text/html' },
    redirect: 'follow',
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 404) throw new Error('That public Codeforces problem was not found.');
  if (!response.ok) throw new Error(`Codeforces returned HTTP ${response.status} while loading the statement.`);

  const finalHost = new URL(response.url).hostname.toLowerCase();
  if (finalHost !== 'codeforces.com' && !finalHost.endsWith('.codeforces.com')) {
    throw new Error('Codeforces redirected the statement request to an unexpected site.');
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('html')) {
    throw new Error('Codeforces did not return an HTML problem statement.');
  }
  const html = await readBoundedStatement(response);
  if (!html.includes('problem-statement')) {
    throw new Error('Codeforces did not return a readable public problem statement.');
  }
  return html;
}

async function notifyTracker(record, message) {
  if (!Number.isInteger(record.appTabId)) return;
  try {
    await chrome.tabs.sendMessage(record.appTabId, {
      ...message,
      type: 'submission-status',
      statusType: message.type,
      requestId: record.requestId,
    });
  } catch {
    // The tracker tab may have closed while Codeforces processed the request.
  }
}

async function fillReadyTab(tabId, requestId) {
  if (!Number.isInteger(tabId) || !REQUEST_ID_PATTERN.test(requestId || '')) return;
  const key = pendingKey(requestId);
  const stored = await chrome.storage.session.get(key);
  const record = stored[key];
  if (!record || ['submitted', 'failed'].includes(record.state)) return;
  record.tabId = tabId;
  record.state = 'filling';
  await chrome.storage.session.set({ [key]: record });
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'fill-codeforces-form', requestId, submission: record.submission });
  } catch {
    await notifyTracker(record, { type: 'submission-failed', message: 'The submission form did not load. Check that you are signed in and try again.' });
    await chrome.storage.session.remove(key);
    await chrome.tabs.remove(tabId).catch(() => {});
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'probe') {
    sendResponse({ ok: true, capabilities: ['statement-fetch', 'submission'] });
    return false;
  }

  if (message?.type === 'fetch-problem-statement') {
    if (!validStatementRequest(message)) {
      sendResponse({ ok: false, error: 'The public statement request is invalid.' });
      return false;
    }
    void (async () => {
      if (!(await isAllowedTrackerSender(sender))) {
        sendResponse({ ok: false, error: 'Enable the companion for this tracker site, then try again.' });
        return;
      }
      try {
        const html = await fetchPublicStatement(message.contestId, message.index);
        sendResponse({ ok: true, html });
      } catch (error) {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : 'The Codeforces statement could not be fetched.',
        });
      }
    })();
    return true;
  }

  if (message?.type === 'codeforces-form-ready') {
    void fillReadyTab(sender.tab?.id, message.requestId);
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'codeforces-submit-started') {
    void (async () => {
      const key = pendingKey(message.requestId);
      const stored = await chrome.storage.session.get(key);
      const record = stored[key];
      if (!record) return;
      record.state = 'submitted';
      record.tabId = sender.tab?.id ?? record.tabId;
      await chrome.storage.session.set({ [key]: record });
    })();
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'codeforces-submit-error') {
    void (async () => {
      const key = pendingKey(message.requestId);
      const stored = await chrome.storage.session.get(key);
      const record = stored[key];
      if (!record) return;
      record.state = 'failed';
      await notifyTracker(record, { type: 'submission-failed', message: message.message || 'Codeforces rejected the submission form.' });
      await chrome.storage.session.remove(key);
      if (Number.isInteger(record.tabId)) await chrome.tabs.remove(record.tabId).catch(() => {});
    })();
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type !== 'queue-submission' || !validSubmission(message.submission)) {
    if (message?.type === 'queue-submission') sendResponse({ ok: false, error: 'The submission request is invalid.' });
    return false;
  }

  void (async () => {
    const submission = message.submission;
    const key = pendingKey(submission.requestId);
    const existing = await chrome.storage.session.get(key);
    if (existing[key]) {
      sendResponse({ ok: false, error: 'This submission request has already been used.' });
      return;
    }
    const record = { requestId: submission.requestId, appTabId: sender.tab?.id, tabId: null, state: 'opening', submission };
    await chrome.storage.session.set({ [key]: record });
    const url = `https://codeforces.com/contest/${submission.contestId}/submit?cf-tracker-request=${encodeURIComponent(submission.requestId)}`;
    try {
      const tab = await chrome.tabs.create({ url, active: false });
      const latest = await chrome.storage.session.get(key);
      const current = latest[key] || record;
      current.tabId = tab.id;
      if (current.state === 'opening') current.state = 'opened';
      await chrome.storage.session.set({ [key]: current });
      sendResponse({ ok: true });
      if (current.state === 'ready') void fillReadyTab(tab.id, submission.requestId);
    } catch {
      await chrome.storage.session.remove(key);
      sendResponse({ ok: false, error: 'Chrome or Edge could not open a background Codeforces tab.' });
    }
  })();
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url?.startsWith('https://codeforces.com/')) return;
  void (async () => {
    const all = await chrome.storage.session.get(null);
    for (const [key, record] of Object.entries(all)) {
      if (!key.startsWith(STORAGE_PREFIX) || record.tabId !== tabId) continue;
      const match = tab.url.match(/\/contestSubmission\/(\d+)|\/contest\/\d+\/submission\/(\d+)/);
      if (match) {
        const submissionId = Number(match[1] || match[2]);
        await notifyTracker(record, { type: 'submission-result', submissionId });
        await chrome.storage.session.remove(key);
        await chrome.tabs.remove(tabId).catch(() => {});
      } else if (record.state === 'submitted' && /\/contest\/\d+\/submit(?:\?|$)/.test(tab.url) && !tab.url.includes('cf-tracker-request=')) {
        await notifyTracker(record, { type: 'submission-failed', message: 'Codeforces returned to the submission form. Review the form and try again.' });
        await chrome.storage.session.remove(key);
        await chrome.tabs.remove(tabId).catch(() => {});
      } else if (['opening', 'opened', 'filling'].includes(record.state)
        && !new RegExp(`/contest/${record.submission.contestId}/submit(?:\\?|$)`).test(new URL(tab.url).pathname + new URL(tab.url).search)) {
        await notifyTracker(record, { type: 'submission-failed', message: 'Codeforces redirected away from the submission form. Sign in to Codeforces in this browser, then try again.' });
        await chrome.storage.session.remove(key);
        await chrome.tabs.remove(tabId).catch(() => {});
      }
    }
  })();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const all = await chrome.storage.session.get(null);
    for (const [key, record] of Object.entries(all)) {
      if (!key.startsWith(STORAGE_PREFIX) || record.tabId !== tabId) continue;
      await chrome.storage.session.remove(key);
      if (record.state !== 'failed') await notifyTracker(record, { type: 'submission-failed', message: 'The Codeforces submission tab was closed before the result arrived.' });
    }
  })();
});
