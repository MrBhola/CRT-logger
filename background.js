// Background Service Worker for CRT Logger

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

        // Trigger centralized remote sync in the background
        triggerBackgroundSync(currentLogs);
      } catch (err) {
        console.error('Service worker failed to save log:', err);
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true; // Keep response channel open for async callback
  }
});

// ==========================================
// Centralized Background Sync (Gist & Snippet)
// ==========================================

async function triggerBackgroundSync(currentLogs) {
  try {
    const config = await chrome.storage.local.get([
      'syncProvider',
      'githubToken',
      'githubGistId',
      'bitbucketUsername',
      'bitbucketWorkspace',
      'bitbucketAppPassword',
      'bitbucketSnippetId'
    ]);

    const provider = config.syncProvider || 'none';
    if (provider === 'none') return;

    console.log(`Background service worker: Triggering sync with ${provider}...`);

    let remoteLogs = [];
    let isConnected = false;

    if (provider === 'github' && config.githubToken && config.githubGistId) {
      const res = await fetch(`https://api.github.com/gists/${config.githubGistId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${config.githubToken}`,
          'Accept': 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        const gist = await res.json();
        const file = gist.files['crt_review_logs.json'];
        if (file) {
          let content = file.content;
          if (file.truncated) {
            const rawRes = await fetch(file.raw_url);
            if (rawRes.ok) content = await rawRes.text();
          }
          remoteLogs = JSON.parse(content);
          isConnected = true;
        }
      }
    } else if (provider === 'bitbucket' && config.bitbucketUsername && config.bitbucketAppPassword && config.bitbucketSnippetId && config.bitbucketWorkspace) {
      const res = await fetch(`https://api.bitbucket.org/2.0/snippets/${config.bitbucketWorkspace}/${config.bitbucketSnippetId}/files/crt_review_logs.json`, {
        method: 'GET',
        headers: {
          'Authorization': 'Basic ' + btoa(config.bitbucketUsername + ':' + config.bitbucketAppPassword),
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        remoteLogs = await res.json();
        isConnected = true;
      }
    }

    if (isConnected) {
      const mergedMap = new Map();
      if (Array.isArray(remoteLogs)) {
        remoteLogs.forEach(log => {
          if (log && log.id) mergedMap.set(log.id, log);
        });
      }
      currentLogs.forEach(log => {
        if (log && log.id) {
          if (!mergedMap.has(log.id)) mergedMap.set(log.id, log);
        }
      });

      const mergedLogs = Array.from(mergedMap.values());
      mergedLogs.sort((a, b) => b.timestamp - a.timestamp);

      await chrome.storage.local.set({ pr_review_logs: mergedLogs });

      if (provider === 'github') {
        await fetch(`https://api.github.com/gists/${config.githubGistId}`, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${config.githubToken}`,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            files: {
              'crt_review_logs.json': {
                content: JSON.stringify(mergedLogs, null, 2)
              }
            }
          })
        });
      } else if (provider === 'bitbucket') {
        await fetch(`https://api.bitbucket.org/2.0/snippets/${config.bitbucketWorkspace}/${config.bitbucketSnippetId}`, {
          method: 'PUT',
          headers: {
            'Authorization': 'Basic ' + btoa(config.bitbucketUsername + ':' + config.bitbucketAppPassword),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            files: {
              'crt_review_logs.json': {
                contents: JSON.stringify(mergedLogs, null, 2)
              }
            }
          })
        });
      }
      console.log('Background sync completed successfully.');
    }
  } catch (err) {
    console.error('Background sync failed:', err);
  }
}
