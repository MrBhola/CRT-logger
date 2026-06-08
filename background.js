// Background Service Worker for Bitbucket PR Review Logger

// Listen for tab updates to handle Single Page Application (SPA) navigation in Bitbucket.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // We notify the content script when the navigation is complete and it's a PR URL
  if (changeInfo.status === 'complete' && tab.url) {
    if (tab.url.includes('bitbucket.org') && tab.url.includes('/pull-requests/')) {
      chrome.tabs.sendMessage(tabId, {
        type: 'URL_CHANGED',
        url: tab.url
      }).catch((err) => {
        // This error is expected if the content script hasn't injected yet or is inactive.
        // We can safely ignore it.
        console.log(`Could not send URL_CHANGED message to tab ${tabId}:`, err.message);
      });
    }
  }
});

// Listen for messages from content scripts (or other parts of the extension)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SAVE_LOG') {
    // Perform storage write inside the service worker context to guarantee unpartitioned storage access
    (async () => {
      try {
        const result = await chrome.storage.local.get(['pr_review_logs']);
        const currentLogs = result.pr_review_logs || [];
        currentLogs.push(message.data);
        await chrome.storage.local.set({ pr_review_logs: currentLogs });
        console.log('Log saved successfully by background service worker:', message.data);
        sendResponse({ success: true });
      } catch (err) {
        console.error('Service worker failed to save log:', err);
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true; // Keep response channel open for async callback
  }
});
