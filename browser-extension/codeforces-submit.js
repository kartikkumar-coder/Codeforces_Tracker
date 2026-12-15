function requestIdFromUrl() {
  return new URL(location.href).searchParams.get('cf-tracker-request');
}

function currentHandle() {
  const profileLink = document.querySelector('.userbox a[href^="/profile/"]')
    || document.querySelector('a[href^="/profile/"]');
  const match = profileLink?.getAttribute('href')?.match(/^\/profile\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function findLanguage(select, language) {
  const patterns = {
    cpp17: /GNU G\+\+17|GNU C\+\+17|C\+\+17/i,
    python3: /Python\s*3/i,
    java17: /Java\s*17/i,
  };
  return [...select.options].find((option) => patterns[language].test(option.textContent || ''));
}

function waitForForm(timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      const form = document.querySelector('#submitForm');
      const language = form?.querySelector('#programTypeId');
      const source = form?.querySelector('#sourceCodeTextarea');
      if (form && language && source) {
        clearInterval(timer);
        resolve({ form, language, source });
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('The Codeforces submission form did not load.'));
      }
    }, 250);
  });
}

async function fillAndSubmit(requestId, submission) {
  try {
    const { form, language, source } = await waitForForm();
    const handle = currentHandle();
    if (!handle) throw new Error('Sign in to Codeforces in this browser before submitting.');
    if (handle.toLowerCase() !== submission.expectedHandle.toLowerCase()) {
      throw new Error(`This browser is signed in as ${handle}, but the tracker is showing ${submission.expectedHandle}.`);
    }

    const option = findLanguage(language, submission.language);
    if (!option) throw new Error('Codeforces does not offer the selected compiler version on this contest.');
    language.value = option.value;
    language.dispatchEvent(new Event('change', { bubbles: true }));
    source.value = submission.source;
    source.dispatchEvent(new Event('input', { bubbles: true }));
    source.dispatchEvent(new Event('change', { bubbles: true }));

    const submitButton = form.querySelector('input[type="submit"], button[type="submit"]');
    if (!submitButton) throw new Error('The Codeforces submit button was not found.');
    chrome.runtime.sendMessage({ type: 'codeforces-submit-started', requestId });
    if (typeof form.requestSubmit === 'function') form.requestSubmit(submitButton);
    else submitButton.click();
  } catch (error) {
    chrome.runtime.sendMessage({
      type: 'codeforces-submit-error', requestId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

const requestId = requestIdFromUrl();
if (requestId && /^[a-f0-9-]{20,64}$/i.test(requestId)) {
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'fill-codeforces-form' && message.requestId === requestId) {
      void fillAndSubmit(requestId, message.submission);
    }
  });
  chrome.runtime.sendMessage({ type: 'codeforces-form-ready', requestId });
}
