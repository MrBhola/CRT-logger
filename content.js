// Content script for CRT Logger

let currentPrId = null;
let currentPrUrl = null;
let elapsedSeconds = 0;
let timerInterval = null;
let observerInterval = null;
let iframeElement = null;
let widgetElement = null;
let isApprovedTriggered = false;
let isTimerPaused = false;
let lastInteractionTime = Date.now();
let isUserIdle = false;

// Helper: Check if extension context is still valid
function isContextValid() {
  return typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;
}

// Helper: Safe storage operations to prevent errors on extension reload/invalidation
async function safeGetStorage(keys) {
  if (!isContextValid() || !chrome.storage || !chrome.storage.local) {
    return {};
  }
  try {
    return await chrome.storage.local.get(keys);
  } catch (err) {
    console.warn('Storage get failed (context may be invalid):', err.message);
    return {};
  }
}

async function safeSetStorage(data) {
  if (!isContextValid() || !chrome.storage || !chrome.storage.local) {
    return;
  }
  try {
    await chrome.storage.local.set(data);
  } catch (err) {
    console.warn('Storage set failed (context may be invalid):', err.message);
  }
}

async function safeRemoveStorage(keys) {
  if (!isContextValid() || !chrome.storage || !chrome.storage.local) {
    return;
  }
  try {
    await chrome.storage.local.remove(keys);
  } catch (err) {
    console.warn('Storage remove failed (context may be invalid):', err.message);
  }
}

// Self-destruct and clean up DOM if context is invalidated
function checkContextOrSelfDestruct() {
  if (!isContextValid()) {
    console.log('Bitbucket PR Logger context invalidated. Cleaning up and shutting down.');
    cleanup();
    removeTimerWidget();
    if (iframeElement) {
      iframeElement.remove();
      iframeElement = null;
    }
    return false;
  }
  return true;
}

// Initialize when injected
console.log('CRT Logger content script loaded.');
initializeTracker(window.location.href);

// Listen for messages from background.js (SPA Navigation)
if (isContextValid()) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!checkContextOrSelfDestruct()) return;
    if (message.type === 'URL_CHANGED') {
      console.log('SPA URL change detected:', message.url);
      initializeTracker(message.url);
    }
  });
}

// Setup postMessage communications with the injected iframe
window.addEventListener('message', async (event) => {
  if (!checkContextOrSelfDestruct()) return;
  if (!event.data || typeof event.data !== 'object') return;

  if (event.data.type === 'CLOSE_MODAL') {
    hideModal();
  } else if (event.data.type === 'SAVE_LOG_REQUEST') {
    console.log('Save log request received:', event.data.data);
    const logEntry = event.data.data;
    
    if (!isContextValid()) {
      console.warn('Cannot save log: Extension context is invalid.');
      return;
    }
    
    // Delegate storage write to background service worker to guarantee unpartitioned storage access
    chrome.runtime.sendMessage({
      type: 'SAVE_LOG',
      data: logEntry
    }, async (response) => {
      if (chrome.runtime.lastError) {
        console.error('Failed to send save log message to background:', chrome.runtime.lastError.message);
        return;
      }
      
      if (response && response.success) {
        console.log('Review log saved successfully via background service worker.');
        
        // Clear local PR timer state since log succeeded
        if (currentPrId) {
          await safeRemoveStorage([`temp_timer_${currentPrId}`]);
          elapsedSeconds = 0;
        }
        
        cleanup(); // Stop background interval timer and observer
        hideModal();
        removeTimerWidget();
      } else {
        console.error('Background service worker failed to save log:', response ? response.error : 'Unknown error');
      }
    });
  } else if (event.data.type === 'RESET_TIMER') {
    console.log('Timer reset requested.');
    elapsedSeconds = 0;
    if (currentPrId) {
      await safeSetStorage({ [`temp_timer_${currentPrId}`]: 0 });
    }
    updateWidgetTimerText();
  }
});

// Primary tracker initialization
async function initializeTracker(url) {
  if (!checkContextOrSelfDestruct()) return;

  const prMatch = url.match(/\/pull-requests\/(\d+)/);
  if (!prMatch) {
    console.log('Not a pull request page.');
    // Save current timer state before leaving the PR page
    if (currentPrId && elapsedSeconds > 0) {
      await safeSetStorage({ [`temp_timer_${currentPrId}`]: elapsedSeconds });
    }
    removeTimerWidget();
    cleanup();
    currentPrId = null;
    currentPrUrl = null;
    elapsedSeconds = 0;
    return;
  }

  const newPrId = prMatch[1];
  
  // If we are still on the same PR (e.g. switched tabs: Overview -> Diff -> Commits),
  // do not reset the timer, just update the URL and ensure the widget is shown.
  if (currentPrId === newPrId) {
    console.log(`Still on the same PR #${currentPrId}. Keeping timer active.`);
    currentPrUrl = url;
    if (!timerInterval) {
      // If the timer was stopped (e.g., after saving a log), start it fresh from 0
      elapsedSeconds = 0;
      startTimer();
      startButtonObserver();
    }
    showTimerWidget();
    return;
  }

  // Save current timer state of previous PR before switching
  if (currentPrId && elapsedSeconds > 0) {
    await safeSetStorage({ [`temp_timer_${currentPrId}`]: elapsedSeconds });
  }

  // Clean up existing operations for the old PR
  cleanup();

  currentPrId = newPrId;
  currentPrUrl = url;
  isApprovedTriggered = false;
  isTimerPaused = false;

  console.log(`Tracking PR #${currentPrId} on page: ${url}`);

  // Retrieve temporary timer state for new PR
  const timerKey = `temp_timer_${currentPrId}`;
  const data = await safeGetStorage([timerKey]);
  elapsedSeconds = data[timerKey] || 0;
  console.log(`Resuming timer from storage: ${elapsedSeconds}s`);

  // Setup active timer
  startTimer();

  // Setup Approve button scanning
  startButtonObserver();
  
  // Inject the iframe if it's not already in the DOM
  ensureIframeInjected();

  // Show bottom center floating timer widget
  showTimerWidget();
}

function cleanup() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (observerInterval) {
    clearInterval(observerInterval);
    observerInterval = null;
  }
}

// Interaction Tracking to pause timer during inactivity
function resetInteractionTimer() {
  if (!isContextValid()) return;
  lastInteractionTime = Date.now();
  if (isUserIdle) {
    isUserIdle = false;
    updateWidgetDisplay();
  }
}

// Attach interaction listeners
const interactionEvents = ['mousemove', 'mousedown', 'keypress', 'scroll', 'click', 'touchstart'];
interactionEvents.forEach(evt => {
  document.addEventListener(evt, resetInteractionTimer, { passive: true });
});

// Active Timer Logic
function startTimer() {
  lastInteractionTime = Date.now();
  isUserIdle = false;

  timerInterval = setInterval(() => {
    if (!checkContextOrSelfDestruct()) return;

    // Check for inactivity (15 seconds)
    const now = Date.now();
    const idleTime = now - lastInteractionTime;
    
    if (idleTime > 15000) {
      if (!isUserIdle) {
        isUserIdle = true;
        console.log('User inactive for 15s. Pausing timer.');
        updateWidgetDisplay();
      }
    } else {
      if (isUserIdle) {
        isUserIdle = false;
        console.log('User active again. Resuming timer.');
        updateWidgetDisplay();
      }
    }

    // Only increment timer if not paused, not idle, page is visible, and window is focused
    if (!isTimerPaused && !isUserIdle && document.visibilityState === 'visible' && document.hasFocus()) {
      elapsedSeconds++;
      
      // Auto-save timer state to storage every 5 seconds
      if (elapsedSeconds % 5 === 0 && currentPrId) {
        safeSetStorage({ [`temp_timer_${currentPrId}`]: elapsedSeconds });
      }

      // Update widget text representation
      updateWidgetTimerText();
    }
  }, 1000);
}

// Pause timer when document becomes hidden
document.addEventListener('visibilitychange', () => {
  if (!isContextValid()) return;
  if (document.visibilityState === 'hidden' && currentPrId && elapsedSeconds > 0) {
    safeSetStorage({ [`temp_timer_${currentPrId}`]: elapsedSeconds });
  }
});

// Periodic observer to locate and bind click listeners to the "Approve" button
function startButtonObserver() {
  let boundButtons = new Set();

  observerInterval = setInterval(() => {
    if (!checkContextOrSelfDestruct()) return;

    const approveBtn = findApproveButton();
    if (approveBtn && !boundButtons.has(approveBtn)) {
      console.log('Approve button located. Attaching event listener.');
      boundButtons.add(approveBtn);

      approveBtn.addEventListener('click', () => {
        if (!checkContextOrSelfDestruct()) return;
        console.log('Approve button clicked. Monitoring for success state change...');
        monitorApprovalSuccess(approveBtn);
      });
    }
  }, 1500);
}

// Locate "Approve" button in DOM
function findApproveButton() {
  const buttons = document.querySelectorAll('button');
  for (const btn of buttons) {
    const text = btn.innerText.trim().toLowerCase();
    if (text === 'approve') {
      return btn;
    }
  }
  return null;
}

// Locate "Unapprove" or "Approved" button which denotes that it has been approved
function findUnapproveButton() {
  const buttons = document.querySelectorAll('button');
  for (const btn of buttons) {
    const text = btn.innerText.trim().toLowerCase();
    if (text === 'unapprove' || text === 'approved') {
      return btn;
    }
  }
  return null;
}

// Poll DOM for a short window after click to confirm approval transition
function monitorApprovalSuccess(clickedBtn) {
  let attempts = 0;
  const maxAttempts = 20; // Check for up to 4 seconds

  const pollInterval = setInterval(() => {
    if (!checkContextOrSelfDestruct()) {
      clearInterval(pollInterval);
      return;
    }

    attempts++;
    
    const unapproveBtn = findUnapproveButton();
    const currentBtnText = clickedBtn ? clickedBtn.innerText.trim().toLowerCase() : '';

    const isSuccess = unapproveBtn || 
                      currentBtnText === 'unapprove' || 
                      currentBtnText === 'approved';

    if (isSuccess) {
      clearInterval(pollInterval);
      if (!isApprovedTriggered) {
        isApprovedTriggered = true;
        console.log('Approval success state detected! Triggering logger modal.');
        triggerLoggerModal();
      }
    } else if (attempts >= maxAttempts) {
      clearInterval(pollInterval);
      console.log('Approval success polling timed out. No change detected.');
    }
  }, 200);
}

// Helper: Extract source branch text from Bitbucket page
function getSourceBranchText() {
  const sourceSelectors = [
    '[data-testid="source-branch-name"]',
    '[data-testid="pull-request-source-branch-name"]',
    '[data-testid="source-branch-trigger"]',
    '.source-branch',
    '[data-qa="source-branch"]',
    '.source-branch-name'
  ];

  for (const selector of sourceSelectors) {
    const el = document.querySelector(selector);
    if (el) {
      const text = el.innerText || el.getAttribute('title') || el.textContent;
      if (text && text.trim()) {
        return text.trim();
      }
    }
  }

  const genericSelectors = [
    '.branch-name',
    '.branch-label',
    '.branch-name-link',
    '[data-testid="branch-label"]',
    'a[href*="/branch/"]',
    'a[href*="/compare/"]'
  ];

  for (const selector of genericSelectors) {
    const el = document.querySelector(selector);
    if (el) {
      const text = el.innerText || el.getAttribute('title') || el.textContent;
      if (text && text.trim()) {
        return text.trim();
      }
    }
  }

  return '';
}

// Metadata scraper
function getPrMetadata() {
  const h1 = document.querySelector('h1');
  const rawTitle = h1 ? h1.innerText.trim() : document.title.split(' - ')[0];
  
  let title = rawTitle;
  const titleMatch = rawTitle.match(/Pull Request #\d+:\s*(.*)/i);
  if (titleMatch) {
    title = titleMatch[1];
  }

  const url = window.location.href;
  
  const pathParts = window.location.pathname.split('/');
  let repoName = 'Unknown Repo';
  const prIndex = pathParts.indexOf('pull-requests');
  if (prIndex > 1) {
    repoName = pathParts[prIndex - 1];
  }

  // Updated Jira Regex to support keys containing numbers (e.g. JBV1-46323)
  const jiraRegex = /[A-Z][A-Z0-9]{1,9}-\d+/i;
  let jiraKey = '';
  
  // 1. Try to extract from the source branch first
  const sourceBranchText = getSourceBranchText();
  if (sourceBranchText) {
    const branchMatch = sourceBranchText.match(jiraRegex);
    if (branchMatch) {
      jiraKey = branchMatch[0].toUpperCase();
      console.log('Jira Key extracted from source branch:', jiraKey, 'Branch text:', sourceBranchText);
    }
  }

  // 2. Fallback to PR Title
  if (!jiraKey) {
    const titleMatch = title.match(jiraRegex);
    if (titleMatch) {
      jiraKey = titleMatch[0].toUpperCase();
      console.log('Jira Key extracted from PR title:', jiraKey);
    }
  }

  // 3. Fallback to URL
  if (!jiraKey) {
    const urlMatch = url.match(jiraRegex);
    if (urlMatch) {
      jiraKey = urlMatch[0].toUpperCase();
      console.log('Jira Key extracted from URL:', jiraKey);
    }
  }

  // 4. Fallback: scan all a and span elements on page
  if (!jiraKey) {
    const branchElements = document.querySelectorAll('a, span');
    for (const el of branchElements) {
      const text = el.innerText.trim();
      const match = text.match(jiraRegex);
      if (match) {
        jiraKey = match[0].toUpperCase();
        console.log('Jira Key extracted from page elements fallback:', jiraKey);
        break;
      }
    }
  }

  return {
    prId: currentPrId,
    title: title,
    url: url,
    repo: repoName,
    elapsedSeconds: elapsedSeconds,
    jiraKey: jiraKey
  };
}

// Injected Iframe Management
function ensureIframeInjected() {
  if (!isContextValid()) return;
  if (document.getElementById('pr-review-logger-iframe')) {
    return;
  }

  iframeElement = document.createElement('iframe');
  iframeElement.id = 'pr-review-logger-iframe';
  try {
    iframeElement.src = chrome.runtime.getURL('modal.html');
  } catch (err) {
    console.warn('Failed to get extension URL (context invalidated):', err.message);
    return;
  }
  
  Object.assign(iframeElement.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '100vw',
    height: '100vh',
    border: 'none',
    zIndex: '2147483647',
    background: 'transparent',
    display: 'none',
    pointerEvents: 'none'
  });

  document.body.appendChild(iframeElement);
}

function triggerLoggerModal() {
  if (!checkContextOrSelfDestruct()) return;
  ensureIframeInjected();
  
  const metadata = getPrMetadata();
  console.log('PR Metadata for logger:', metadata);

  // Hide the floating widget while logging
  if (widgetElement) {
    widgetElement.style.display = 'none';
  }

  // Show the iframe
  if (iframeElement) {
    iframeElement.style.display = 'block';
    iframeElement.style.pointerEvents = 'auto';

    // Send data to modal
    setTimeout(() => {
      if (iframeElement && iframeElement.contentWindow) {
        iframeElement.contentWindow.postMessage({
          type: 'PR_APPROVED_METADATA',
          data: metadata
        }, '*');
      }
    }, 100);
  }
}

function hideModal() {
  if (iframeElement) {
    iframeElement.style.display = 'none';
    iframeElement.style.pointerEvents = 'none';
  }
  // Restore the floating widget if tracking is active
  if (widgetElement && currentPrId) {
    widgetElement.style.display = 'flex';
  }
}

// Floating Timer Widget creation at Bottom Center
function showTimerWidget() {
  if (!checkContextOrSelfDestruct()) return;

  if (widgetElement) {
    widgetElement.style.display = 'flex';
    updateWidgetDisplay();
    updateWidgetTimerText();
    return;
  }

  // Create stylesheet for pulsing animation
  if (!document.getElementById('pr-logger-widget-styles')) {
    const style = document.createElement('style');
    style.id = 'pr-logger-widget-styles';
    style.textContent = `
      @keyframes prPulse {
        0% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.3); opacity: 0.5; }
        100% { transform: scale(1); opacity: 1; }
      }
      .pr-pulse-dot {
        animation: prPulse 2s infinite ease-in-out;
      }
      .pr-widget-btn:hover {
        background-color: rgba(255, 255, 255, 0.1) !important;
      }
      .pr-widget-btn:active {
        transform: scale(0.95);
      }
    `;
    document.head.appendChild(style);
  }

  widgetElement = document.createElement('div');
  widgetElement.id = 'pr-review-timer-widget';
  
  // Custom styling: Deep navy-blue slate theme with glowing emerald borders
  Object.assign(widgetElement.style, {
    position: 'fixed',
    bottom: '24px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: '2147483640',
    backgroundColor: '#0a0e17', // Very deep navy
    border: '2px solid #10b981', // Glowing emerald border
    borderRadius: '30px',
    padding: '6px 14px',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    boxShadow: '0 10px 25px rgba(0, 0, 0, 0.6), 0 0 20px rgba(16, 185, 129, 0.2)',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: '#ffffff',
    pointerEvents: 'auto',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    backdropFilter: 'blur(8px)',
  });

  // Pulse Dot
  const pulseDot = document.createElement('span');
  pulseDot.id = 'pr-widget-pulse';
  pulseDot.className = 'pr-pulse-dot';
  Object.assign(pulseDot.style, {
    width: '8px',
    height: '8px',
    backgroundColor: '#10b981',
    borderRadius: '50%',
    display: 'inline-block',
  });

  // Title Label
  const label = document.createElement('span');
  label.id = 'pr-widget-label';
  label.innerText = 'PR Review:';
  Object.assign(label.style, {
    fontSize: '11px',
    fontWeight: '700',
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  });

  // Time Display
  const timeText = document.createElement('span');
  timeText.id = 'pr-widget-time';
  timeText.innerText = '00:00';
  Object.assign(timeText.style, {
    fontSize: '13px',
    fontWeight: '700',
    fontFamily: 'monospace, monospace',
    color: '#ffffff',
    minWidth: '50px',
    textAlign: 'center',
  });

  // Play/Pause Button
  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'pr-widget-toggle';
  toggleBtn.className = 'pr-widget-btn';
  toggleBtn.title = 'Pause Timer';
  Object.assign(toggleBtn.style, {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#10b981',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4px',
    borderRadius: '50%',
    transition: 'all 0.2s',
    outline: 'none',
  });
  
  toggleBtn.innerHTML = `
    <svg id="pr-toggle-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <rect x="6" y="4" width="4" height="16"></rect>
      <rect x="14" y="4" width="4" height="16"></rect>
    </svg>
  `;

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!checkContextOrSelfDestruct()) return;
    isTimerPaused = !isTimerPaused;
    updateWidgetDisplay();
  });

  // Save Button
  const saveBtn = document.createElement('button');
  saveBtn.id = 'pr-widget-save';
  saveBtn.className = 'pr-widget-btn';
  saveBtn.title = 'Save Review Log';
  Object.assign(saveBtn.style, {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#10b981',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4px',
    borderRadius: '50%',
    transition: 'all 0.2s',
    outline: 'none',
  });
  
  saveBtn.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
      <polyline points="17 21 17 13 7 13 7 21"></polyline>
      <polyline points="7 3 7 8 15 8"></polyline>
    </svg>
  `;

  saveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!checkContextOrSelfDestruct()) return;
    console.log('Save button clicked in floating widget. Triggering logger modal.');
    triggerLoggerModal();
  });

  widgetElement.appendChild(pulseDot);
  widgetElement.appendChild(label);
  widgetElement.appendChild(timeText);
  widgetElement.appendChild(toggleBtn);
  widgetElement.appendChild(saveBtn);

  document.body.appendChild(widgetElement);
  updateWidgetDisplay();
  updateWidgetTimerText();
}

function updateWidgetDisplay() {
  if (!widgetElement) return;

  const pulseDot = document.getElementById('pr-widget-pulse');
  const toggleBtn = document.getElementById('pr-widget-toggle');
  const saveBtn = document.getElementById('pr-widget-save');
  const label = document.getElementById('pr-widget-label');
  
  if (isTimerPaused) {
    if (pulseDot) {
      pulseDot.style.backgroundColor = '#f59e0b'; // Yellow/Amber
      pulseDot.className = ''; // Stop pulse
    }
    if (toggleBtn) {
      toggleBtn.title = 'Resume Timer';
      toggleBtn.style.color = '#f59e0b';
      toggleBtn.innerHTML = `
        <svg id="pr-toggle-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="5 3 19 12 5 21 5 3"></polygon>
        </svg>
      `;
    }
    if (saveBtn) {
      saveBtn.style.color = '#f59e0b';
    }
    if (label) {
      label.innerText = 'Paused:';
      label.style.color = '#f59e0b';
    }
    widgetElement.style.borderColor = '#f59e0b';
    widgetElement.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.6), 0 0 20px rgba(245, 158, 11, 0.2)';
  } else if (isUserIdle) {
    if (pulseDot) {
      pulseDot.style.backgroundColor = '#f59e0b'; // Yellow/Amber
      pulseDot.className = ''; // Stop pulse
    }
    if (toggleBtn) {
      toggleBtn.title = 'Pause Timer';
      toggleBtn.style.color = '#f59e0b';
      toggleBtn.innerHTML = `
        <svg id="pr-toggle-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <rect x="6" y="4" width="4" height="16"></rect>
          <rect x="14" y="4" width="4" height="16"></rect>
        </svg>
      `;
    }
    if (saveBtn) {
      saveBtn.style.color = '#f59e0b';
    }
    if (label) {
      label.innerText = 'Idle Paused:';
      label.style.color = '#f59e0b';
    }
    widgetElement.style.borderColor = '#f59e0b';
    widgetElement.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.6), 0 0 20px rgba(245, 158, 11, 0.2)';
  } else {
    if (pulseDot) {
      pulseDot.style.backgroundColor = '#10b981'; // Emerald
      pulseDot.className = 'pr-pulse-dot';
    }
    if (toggleBtn) {
      toggleBtn.title = 'Pause Timer';
      toggleBtn.style.color = '#10b981';
      toggleBtn.innerHTML = `
        <svg id="pr-toggle-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <rect x="6" y="4" width="4" height="16"></rect>
          <rect x="14" y="4" width="4" height="16"></rect>
        </svg>
      `;
    }
    if (saveBtn) {
      saveBtn.style.color = '#10b981';
    }
    if (label) {
      label.innerText = 'PR Review:';
      label.style.color = '#94a3b8';
    }
    widgetElement.style.borderColor = '#10b981';
    widgetElement.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.6), 0 0 20px rgba(16, 185, 129, 0.2)';
  }
}

function updateWidgetTimerText() {
  const timeText = document.getElementById('pr-widget-time');
  if (timeText) {
    timeText.innerText = formatWidgetTime(elapsedSeconds);
  }
}

function formatWidgetTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  
  const pad = (num) => String(num).padStart(2, '0');
  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

function removeTimerWidget() {
  if (widgetElement) {
    widgetElement.remove();
    widgetElement = null;
  }
}
