// Controller for the PR Review Logger Dashboard action popup

let allLogs = [];

document.addEventListener('DOMContentLoaded', async () => {
  console.log('PR Review Logger popup: DOMContentLoaded fired.');
  try {
    // Initialize date field in manual form to today's date
    const today = new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById('manDate');
    if (dateInput) {
      dateInput.value = today;
      console.log('Initialized manual log date input to:', today);
    } else {
      console.warn("Element 'manDate' not found during popup load.");
    }

    // Load and render history
    console.log('Triggering loadAndRenderHistory...');
    await loadAndRenderHistory();

    // Setup Event Listeners
    console.log('Triggering setupEventListeners...');
    setupEventListeners();
    console.log('Popup initialization completed successfully.');
  } catch (err) {
    console.error('CRITICAL ERROR in popup.js DOMContentLoaded listener:', err);
  }
});

// Event Listeners Configuration
function setupEventListeners() {
  // Toggle Manual Form Accordion
  const toggleBtn = document.getElementById('toggleManualFormBtn');
  const cancelBtn = document.getElementById('cancelManualLogBtn');
  const manualSection = document.getElementById('manualFormSection');
  
  if (!toggleBtn || !cancelBtn || !manualSection) {
    console.error('Required manual log form toggle elements not found:', { toggleBtn, cancelBtn, manualSection });
  }

  const toggleManual = () => {
    manualSection.classList.toggle('hidden');
    if (!manualSection.classList.contains('hidden')) {
      const jiraKeyInput = document.getElementById('manJiraKey');
      if (jiraKeyInput) jiraKeyInput.focus();
      toggleBtn.innerHTML = `
        <svg class="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path>
        </svg> Hide Form`;
    } else {
      toggleBtn.innerHTML = `
        <svg class="w-3 h-3 text-green-450" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path>
        </svg> Log Manual`;
    }
  };

  if (toggleBtn) toggleBtn.addEventListener('click', toggleManual);
  if (cancelBtn) cancelBtn.addEventListener('click', toggleManual);

  // Manual Log Submission
  const manualLogForm = document.getElementById('manualLogForm');
  if (manualLogForm) {
    manualLogForm.addEventListener('submit', handleManualLogSubmit);
  } else {
    console.error("Element 'manualLogForm' not found.");
  }

  // Search Input
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', handleSearch);
  } else {
    console.error("Element 'searchInput' not found.");
  }

  // Edit Modal Cancel Button
  const closeEditModalBtn = document.getElementById('closeEditModalBtn');
  if (closeEditModalBtn) {
    closeEditModalBtn.addEventListener('click', () => {
      document.getElementById('editModal').classList.add('hidden');
    });
  }

  // Edit Modal Save Button
  const saveEditBtn = document.getElementById('saveEditBtn');
  if (saveEditBtn) {
    saveEditBtn.addEventListener('click', handleSaveEdit);
  }

  // Clear History
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener('click', handleClearHistory);
  }

  // Export CSV
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', handleExportCsv);
  }

  // Copy Jira List
  const copyJiraBtn = document.getElementById('copyJiraBtn');
  if (copyJiraBtn) {
    copyJiraBtn.addEventListener('click', handleCopyJiraList);
  }

  // Sync Status Badge Click (Toggle Settings Panel)
  const syncStatusBadge = document.getElementById('syncStatusBadge');
  const syncSetupSection = document.getElementById('syncSetupSection');
  const closeSyncSetupBtn = document.getElementById('closeSyncSetupBtn');
  
  if (syncStatusBadge && syncSetupSection) {
    syncStatusBadge.addEventListener('click', () => {
      syncSetupSection.classList.toggle('hidden');
      if (!syncSetupSection.classList.contains('hidden')) {
        initSyncConfig();
      }
    });
  }
  
  if (closeSyncSetupBtn && syncSetupSection) {
    closeSyncSetupBtn.addEventListener('click', () => {
      syncSetupSection.classList.add('hidden');
    });
  }

  // Provider Select Change
  const syncProviderSelect = document.getElementById('syncProvider');
  if (syncProviderSelect) {
    syncProviderSelect.addEventListener('change', (e) => {
      toggleProviderFields(e.target.value);
    });
  }

  // Save Sync Configuration Button Click
  const saveSyncConfigBtn = document.getElementById('saveSyncConfigBtn');
  if (saveSyncConfigBtn) {
    saveSyncConfigBtn.addEventListener('click', handleSaveSyncConfig);
  }
}

// Fetch logs from storage and render them (offline-first)
async function loadAndRenderHistory() {
  console.log('loadAndRenderHistory: Querying local storage first...');
  try {
    // 1. Load and render local logs immediately
    const data = await chrome.storage.local.get(['pr_review_logs']);
    allLogs = data.pr_review_logs || [];
    allLogs.sort((a, b) => b.timestamp - a.timestamp);

    calculateMetrics(allLogs);
    renderLogs(allLogs);
    
    // Initialize status badge UI
    const config = await chrome.storage.local.get(['syncProvider', 'githubGistId', 'bitbucketSnippetId']);
    const provider = config.syncProvider || 'none';
    const hasRemoteId = !!(config.githubGistId || config.bitbucketSnippetId);
    updateSyncStatusBadge(provider, provider !== 'none' && hasRemoteId);

    // 2. Fire off sync asynchronously in the background
    if (provider !== 'none') {
      triggerCentralizedSync(allLogs).then(async () => {
        // If the sync merged new data, re-render
        const updatedData = await chrome.storage.local.get(['pr_review_logs']);
        const updatedLogs = updatedData.pr_review_logs || [];
        
        if (JSON.stringify(updatedLogs) !== JSON.stringify(allLogs)) {
          allLogs = updatedLogs;
          allLogs.sort((a, b) => b.timestamp - a.timestamp);
          calculateMetrics(allLogs);
          renderLogs(allLogs);
        }
      }).catch(err => {
        console.warn('Background load-and-render sync failed:', err);
      });
    }
  } catch (err) {
    console.error('loadAndRenderHistory: Failed to load review logs:', err);
  }
}

// Calculate and render dashboard metrics
function calculateMetrics(logs) {
  try {
    const prCount = logs.length;
    let totalSeconds = 0;
    
    // Calculate total time
    logs.forEach(log => {
      totalSeconds += (log.timeSpentSeconds || 0);
    });

    console.log(`calculateMetrics: Total PRs = ${prCount}, Total Seconds = ${totalSeconds}`);

    // Render Stats
    document.getElementById('statPrCount').innerText = prCount;
    document.getElementById('historyBadge').innerText = `${prCount} ${prCount === 1 ? 'log' : 'logs'}`;
    
    // Format total time
    const totalHrs = Math.floor(totalSeconds / 3600);
    const totalMins = Math.floor((totalSeconds % 3600) / 60);
    document.getElementById('statTotalTime').innerText = `${totalHrs}h ${totalMins}m`;

    // Format average time
    if (prCount > 0) {
      const avgSeconds = Math.round(totalSeconds / prCount);
      const avgHrs = Math.floor(avgSeconds / 3600);
      const avgMins = Math.floor((avgSeconds % 3600) / 60);
      if (avgHrs > 0) {
        document.getElementById('statAvgTime').innerText = `${avgHrs}h ${avgMins}m`;
      } else {
        document.getElementById('statAvgTime').innerText = `${avgMins}m`;
      }
    } else {
      document.getElementById('statAvgTime').innerText = '0m';
    }
    console.log('calculateMetrics: Completed successfully.');
  } catch (err) {
    console.error('calculateMetrics: Error calculating stats:', err);
  }
}

// Render log items inside history container
function renderLogs(logsToRender) {
  try {
    const container = document.getElementById('historyContainer');
    const placeholder = document.getElementById('noLogsPlaceholder');

    if (!container || !placeholder) {
      console.error('renderLogs: historyContainer or noLogsPlaceholder elements not found in DOM.');
      return;
    }

    // Clear dynamic logs
    const dynamicLogs = container.querySelectorAll('.log-item');
    dynamicLogs.forEach(el => el.remove());
    console.log(`renderLogs: Cleared ${dynamicLogs.length} old log elements.`);

    if (logsToRender.length === 0) {
      placeholder.classList.remove('hidden');
      console.log('renderLogs: History is empty, showing placeholder.');
      return;
    }

    placeholder.classList.add('hidden');
    console.log(`renderLogs: Rendering ${logsToRender.length} log elements into container.`);

    logsToRender.forEach(log => {
      const item = document.createElement('div');
      item.className = 'log-item p-3 transition-all flex flex-col gap-1.5';

      // Format time spent
      const elapsed = log.timeSpentSeconds || 0;
      const hours = Math.floor(elapsed / 3600);
      const minutes = Math.floor((elapsed % 3600) / 60);
      const seconds = elapsed % 60;
      let timeStr = '';
      if (hours > 0) timeStr += `${hours}h `;
      if (minutes > 0 || hours > 0) timeStr += `${minutes}m `;
      timeStr += `${seconds}s`;

      // Date formatting
      const dateStr = new Date(log.timestamp).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });

      const notesSnippet = log.notes 
        ? `<p style="font-size: 11px; background-color: rgba(0, 0, 0, 0.35); border: 1px solid rgba(255, 255, 255, 0.05);" class="text-gray-400 mt-1 italic line-clamp-2 p-1.5 rounded">${escapeHtml(log.notes)}</p>` 
        : '';

      // Check if Jira Key exists
      const jiraBadge = log.jiraKey 
        ? `<span style="background-color: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); color: #10b981; font-size: 10px;" class="font-bold px-1.5 py-0.5 rounded tracking-wide uppercase cursor-pointer hover:bg-green-500/20 active:scale-95 transition-all" title="Click to copy ticket key" data-copy-key="${escapeHtml(log.jiraKey)}">${escapeHtml(log.jiraKey)}</span>`
        : `<span style="background-color: #1e293b; border: 1px solid #334155; color: #94a3b8; font-size: 10px;" class="font-semibold px-1.5 py-0.5 rounded">NO JIRA</span>`;

      // PR Link vs Title
      const titleLink = log.url 
        ? `<a href="${escapeHtml(log.url)}" target="_blank" class="text-xs font-bold text-gray-200 hover:text-green-400 hover:underline transition-all line-clamp-1 flex-1" title="Open Bitbucket Pull Request">${escapeHtml(log.title)}</a>`
        : `<span class="text-xs font-bold text-gray-200 line-clamp-1 flex-1">${escapeHtml(log.title)}</span>`;

      item.innerHTML = `
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2 flex-1 min-w-0">
            ${jiraBadge}
            ${titleLink}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span style="color: #10b981;" class="text-xs font-black">${timeStr}</span>
          </div>
        </div>
        
        <div class="flex items-center justify-between text-[10px] text-gray-500">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-gray-450">${escapeHtml(log.repo)}</span>
            <span>•</span>
            <span>${dateStr}</span>
          </div>
          
          <div class="flex items-center gap-3 shrink-0">
            <button class="edit-btn text-gray-400 hover:text-green-400 transition-all font-semibold" data-id="${log.id}">Edit</button>
            <button class="delete-btn text-gray-500 hover:text-red-400 transition-all font-semibold" data-id="${log.id}">Delete</button>
          </div>
        </div>
        
        ${notesSnippet}
      `;

      // Add event listener for click on Jira Badge to copy it
      const badge = item.querySelector('[data-copy-key]');
      if (badge) {
        badge.addEventListener('click', (e) => {
          e.stopPropagation();
          navigator.clipboard.writeText(log.jiraKey);
          showToast(`Copied JIRA key: ${log.jiraKey}`);
        });
      }

      // Add Edit/Delete listeners
      const editBtn = item.querySelector('.edit-btn');
      const deleteBtn = item.querySelector('.delete-btn');
      
      if (editBtn) editBtn.addEventListener('click', () => openEditModal(log));
      if (deleteBtn) deleteBtn.addEventListener('click', () => handleDeleteLog(log.id));

      container.appendChild(item);
    });
    console.log('renderLogs: Finished rendering elements.');
  } catch (err) {
    console.error('renderLogs: Error rendering log elements:', err);
  }
}

// Search filter implementation
function handleSearch(e) {
  const query = e.target.value.toLowerCase().trim();
  if (!query) {
    renderLogs(allLogs);
    return;
  }

  const filtered = allLogs.filter(log => {
    return (log.title && log.title.toLowerCase().includes(query)) ||
           (log.repo && log.repo.toLowerCase().includes(query)) ||
           (log.jiraKey && log.jiraKey.toLowerCase().includes(query)) ||
           (log.notes && log.notes.toLowerCase().includes(query));
  });

  renderLogs(filtered);
}

// Manual Form Submission
async function handleManualLogSubmit(e) {
  e.preventDefault();
  console.log('handleManualLogSubmit: Triggered.');

  const jiraKey = document.getElementById('manJiraKey').value.trim().toUpperCase();
  const repo = document.getElementById('manRepo').value.trim();
  const title = document.getElementById('manTitle').value.trim();
  const dateVal = document.getElementById('manDate').value;
  const h = parseInt(document.getElementById('manHours').value, 10) || 0;
  const m = parseInt(document.getElementById('manMinutes').value, 10) || 0;
  const s = parseInt(document.getElementById('manSeconds').value, 10) || 0;
  const url = document.getElementById('manUrl').value.trim();
  const notes = document.getElementById('manNotes').value.trim();

  const timeSpentSeconds = (h * 3600) + (m * 60) + s;
  
  if (timeSpentSeconds <= 0) {
    alert('Please enter a valid review duration greater than zero.');
    return;
  }

  const timestamp = new Date(`${dateVal}T12:00:00`).getTime();

  const newEntry = {
    id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    prId: 'manual',
    title,
    url: url || null,
    repo,
    jiraKey,
    timeSpentSeconds,
    notes,
    timestamp
  };

  try {
    console.log('handleManualLogSubmit: Saving entry:', newEntry);
    allLogs.push(newEntry);
    await chrome.storage.local.set({ pr_review_logs: allLogs });
    
    // Clear manual inputs (except date)
    document.getElementById('manJiraKey').value = '';
    document.getElementById('manRepo').value = '';
    document.getElementById('manTitle').value = '';
    document.getElementById('manHours').value = '0';
    document.getElementById('manMinutes').value = '15';
    document.getElementById('manSeconds').value = '0';
    document.getElementById('manUrl').value = '';
    document.getElementById('manNotes').value = '';
    
    // Hide form section
    document.getElementById('manualFormSection').classList.add('hidden');
    document.getElementById('toggleManualFormBtn').innerHTML = `
      <svg class="w-3 h-3 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path>
      </svg> Log Manual`;

    await loadAndRenderHistory();
    showToast('Manual review log added!');
  } catch (err) {
    console.error('Failed to save manual log:', err);
    alert('Failed to save log.');
  }
}

// Edit Modal Management
function openEditModal(log) {
  document.getElementById('editLogId').value = log.id;
  document.getElementById('editJira').value = log.jiraKey || '';
  document.getElementById('editTitle').value = log.title || '';
  document.getElementById('editRepo').value = log.repo || '';
  document.getElementById('editNotes').value = log.notes || '';

  const elapsed = log.timeSpentSeconds || 0;
  document.getElementById('editHours').value = Math.floor(elapsed / 3600);
  document.getElementById('editMinutes').value = Math.floor((elapsed % 3600) / 60);
  document.getElementById('editSeconds').value = elapsed % 60;

  document.getElementById('editModal').classList.remove('hidden');
  document.getElementById('editJira').focus();
}

async function handleSaveEdit() {
  const logId = document.getElementById('editLogId').value;
  const jiraKey = document.getElementById('editJira').value.trim().toUpperCase();
  const title = document.getElementById('editTitle').value.trim();
  const notes = document.getElementById('editNotes').value.trim();

  const h = parseInt(document.getElementById('editHours').value, 10) || 0;
  const m = parseInt(document.getElementById('editMinutes').value, 10) || 0;
  const s = parseInt(document.getElementById('editSeconds').value, 10) || 0;
  const timeSpentSeconds = (h * 3600) + (m * 60) + s;

  if (timeSpentSeconds <= 0) {
    alert('Please enter a duration greater than zero.');
    return;
  }

  const logIdx = allLogs.findIndex(l => l.id === logId);
  if (logIdx === -1) return;

  allLogs[logIdx].jiraKey = jiraKey;
  allLogs[logIdx].title = title;
  allLogs[logIdx].notes = notes;
  allLogs[logIdx].timeSpentSeconds = timeSpentSeconds;

  try {
    await chrome.storage.local.set({ pr_review_logs: allLogs });
    document.getElementById('editModal').classList.add('hidden');
    await loadAndRenderHistory();
    showToast('Log entry updated!');
  } catch (err) {
    console.error('Failed to update log:', err);
    alert('Failed to save changes.');
  }
}

// Delete Log Entry
async function handleDeleteLog(id) {
  if (!confirm('Are you sure you want to delete this log entry?')) return;

  const filtered = allLogs.filter(l => l.id !== id);
  try {
    await chrome.storage.local.set({ pr_review_logs: filtered });
    await loadAndRenderHistory();
    showToast('Log entry deleted.');
  } catch (err) {
    console.error('Failed to delete log:', err);
  }
}

// Clear Entire History
async function handleClearHistory() {
  if (allLogs.length === 0) return;
  if (!confirm('WARNING: Are you sure you want to delete ALL review logs? This cannot be undone.')) return;

  try {
    await chrome.storage.local.set({ pr_review_logs: [] });
    await loadAndRenderHistory();
    showToast('History cleared.');
  } catch (err) {
    console.error('Failed to clear history:', err);
  }
}

// Export CSV
function handleExportCsv() {
  if (allLogs.length === 0) {
    alert('No review logs available to export.');
    return;
  }

  let csvContent = 'Jira Key,Repository,PR Title,Duration (Seconds),Duration (Formatted),URL,Date Logged,Notes\n';

  allLogs.forEach(log => {
    const dateStr = new Date(log.timestamp).toISOString();
    
    const elapsed = log.timeSpentSeconds || 0;
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor((elapsed % 3600) / 60);
    const seconds = elapsed % 60;
    const formattedDuration = `${hours}h ${minutes}m ${seconds}s`;

    const csvJira = escapeCsvField(log.jiraKey || 'NO JIRA');
    const csvRepo = escapeCsvField(log.repo);
    const csvTitle = escapeCsvField(log.title);
    const csvUrl = escapeCsvField(log.url || '');
    const csvNotes = escapeCsvField(log.notes || '');

    csvContent += `${csvJira},${csvRepo},${csvTitle},${elapsed},${formattedDuration},${csvUrl},${dateStr},${csvNotes}\n`;
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  
  const now = new Date();
  const fileMonth = now.toLocaleString('default', { month: 'short' });
  const fileYear = now.getFullYear();
  
  link.href = url;
  link.setAttribute('download', `Bitbucket_PR_Reviews_${fileMonth}_${fileYear}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  
  showToast('Downloaded CSV Log!');
}

// Format and copy history as a Markdown summary list for JIRA Task logging
function handleCopyJiraList() {
  if (allLogs.length === 0) {
    alert('No review logs available to copy.');
    return;
  }

  const grouped = {};
  let grandTotalSeconds = 0;

  allLogs.forEach(log => {
    const key = log.jiraKey || 'UNTRACKED_TASKS';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(log);
    grandTotalSeconds += (log.timeSpentSeconds || 0);
  });

  const now = new Date();
  const currentMonthYear = now.toLocaleString(undefined, { month: 'long', year: 'numeric' });

  let text = `### Bitbucket PR Review Log - ${currentMonthYear}\n\n`;
  
  Object.keys(grouped).forEach(jiraKey => {
    text += `* **${jiraKey}**:\n`;
    grouped[jiraKey].forEach(log => {
      const elapsed = log.timeSpentSeconds || 0;
      const m = Math.max(1, Math.round(elapsed / 60)); // round to nearest minute, min 1m
      const urlText = log.url ? `([PR Link](${log.url}))` : '';
      const notes = log.notes ? ` - _Notes: ${log.notes}_` : '';
      text += `  - Approved PR: "${log.title}" in repo *${log.repo}* | Time Spent: **${m}m** ${urlText}${notes}\n`;
    });
    text += '\n';
  });

  const totalHrs = Math.floor(grandTotalSeconds / 3600);
  const totalMins = Math.round((grandTotalSeconds % 3600) / 60);
  const formattedGrandTotal = totalHrs > 0 ? `${totalHrs}h ${totalMins}m` : `${totalMins}m`;

  text += `**Grand Total PR Review Time:** ${formattedGrandTotal}\n`;
  
  navigator.clipboard.writeText(text).then(() => {
    showToast('Jira list copied to clipboard!');
  }).catch(err => {
    console.error('Failed to copy text:', err);
    alert('Failed to copy to clipboard.');
  });
}

// Utility: Show status toast message
function showToast(message) {
  const toast = document.getElementById('toast');
  if (toast) {
    document.getElementById('toastMessage').innerText = message;
    toast.classList.remove('opacity-0', 'translate-y-3');
    toast.classList.add('opacity-100', 'translate-y-0');

    setTimeout(() => {
      toast.classList.remove('opacity-100', 'translate-y-0');
      toast.classList.add('opacity-0', 'translate-y-3');
    }, 2500);
  }
}

// Helper: Escape CSV text
function escapeCsvField(val) {
  if (val === null || val === undefined) return '';
  let str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    str = str.replace(/"/g, '""');
    return `"${str}"`;
  }
  return str;
}

// Helper: Escape HTML to avoid XSS injections
function escapeHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================
// Centralized Sync Integration (GitHub & Bitbucket)
// ==========================================

let isSyncInProgress = false;

// Initialize Sync UI and load configuration
async function initSyncConfig() {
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
    const syncProviderSelect = document.getElementById('syncProvider');
    if (syncProviderSelect) {
      syncProviderSelect.value = provider;
      toggleProviderFields(provider);
    }

    // Prefill fields
    if (config.githubToken) document.getElementById('githubToken').value = config.githubToken;
    if (config.githubGistId) document.getElementById('githubGistId').value = config.githubGistId;
    if (config.bitbucketUsername) document.getElementById('bitbucketUsername').value = config.bitbucketUsername;
    if (config.bitbucketWorkspace) document.getElementById('bitbucketWorkspace').value = config.bitbucketWorkspace;
    if (config.bitbucketAppPassword) document.getElementById('bitbucketAppPassword').value = config.bitbucketAppPassword;
    if (config.bitbucketSnippetId) document.getElementById('bitbucketSnippetId').value = config.bitbucketSnippetId;

    updateSyncStatusBadge(provider, !!(config.githubGistId || config.bitbucketSnippetId));
  } catch (err) {
    console.error('Failed to initialize sync configuration UI:', err);
  }
}

// Toggle input fields based on selected sync provider
function toggleProviderFields(provider) {
  const ghFields = document.getElementById('githubFields');
  const bbFields = document.getElementById('bitbucketFields');
  const saveBtn = document.getElementById('saveSyncConfigBtn');

  if (!ghFields || !bbFields || !saveBtn) return;

  if (provider === 'github') {
    ghFields.classList.remove('hidden');
    bbFields.classList.add('hidden');
    saveBtn.innerText = 'Save & Connect Gist';
    saveBtn.style.display = 'block';
  } else if (provider === 'bitbucket') {
    ghFields.classList.add('hidden');
    bbFields.classList.remove('hidden');
    saveBtn.innerText = 'Save & Connect Snippet';
    saveBtn.style.display = 'block';
  } else {
    ghFields.classList.add('hidden');
    bbFields.classList.add('hidden');
    saveBtn.innerText = 'Save Config';
    saveBtn.style.display = 'block';
  }
}

// Update Header Sync Connection Badge State
function updateSyncStatusBadge(provider, isConnected) {
  const badge = document.getElementById('syncStatusBadge');
  const dot = document.getElementById('syncStatusDot');
  const text = document.getElementById('syncStatusText');

  if (!badge || !dot || !text) return;

  badge.classList.remove('border-slate-750', 'border-emerald-900/40', 'border-red-950/40', 'animate-pulse');
  dot.classList.remove('bg-amber-500', 'bg-emerald-500', 'bg-red-500');

  if (provider === 'none') {
    dot.classList.add('bg-amber-500');
    text.innerText = 'Local Profile';
    badge.classList.add('border-slate-750', 'animate-pulse');
    badge.title = 'Local profile only. Click to configure centralized sync.';
  } else if (isConnected) {
    dot.classList.add('bg-emerald-500');
    text.innerText = provider === 'github' ? 'Synced (Gist)' : 'Synced (Snippet)';
    badge.classList.add('border-emerald-900/40');
    badge.title = `Centralized sync connected to your private ${provider === 'github' ? 'GitHub Gist' : 'Bitbucket Snippet'}. Click to configure.`;
  } else {
    dot.classList.add('bg-red-500');
    text.innerText = 'Sync Offline';
    badge.classList.add('border-red-950/40', 'animate-pulse');
    badge.title = 'Remote storage unreachable or credentials invalid. Click to reconfigure.';
  }
}

// GitHub Gist API Actions
async function githubRequest(path, method, token, body = null) {
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };

  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GitHub API Error: ${response.status} - ${errorText}`);
  }

  if (method === 'DELETE' || response.status === 204) {
    return null;
  }
  return response.json();
}

async function githubCreateGist(token, logs) {
  const body = {
    description: 'CRT Logger centralized pull request review history logs.',
    public: false,
    files: {
      'crt_review_logs.json': {
        content: JSON.stringify(logs, null, 2)
      }
    }
  };
  const gist = await githubRequest('/gists', 'POST', token, body);
  return gist.id;
}

async function githubFetchLogs(token, gistId) {
  const gist = await githubRequest(`/gists/${gistId}`, 'GET', token);
  const file = gist.files['crt_review_logs.json'];
  if (!file) throw new Error('crt_review_logs.json file not found in Gist');
  if (file.truncated) {
    const rawRes = await fetch(file.raw_url);
    if (!rawRes.ok) throw new Error('Failed to fetch raw Gist content');
    return rawRes.json();
  }
  return JSON.parse(file.content);
}

async function githubUpdateLogs(token, gistId, logs) {
  const body = {
    files: {
      'crt_review_logs.json': {
        content: JSON.stringify(logs, null, 2)
      }
    }
  };
  await githubRequest(`/gists/${gistId}`, 'PATCH', token, body);
}

// Bitbucket Snippet API Actions
async function bitbucketRequest(path, method, username, appPassword, body = null) {
  const headers = {
    'Authorization': 'Basic ' + btoa(username + ':' + appPassword),
    'Content-Type': 'application/json'
  };

  const response = await fetch(`https://api.bitbucket.org/2.0${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Bitbucket API Error: ${response.status} - ${errorText}`);
  }

  if (response.status === 204) {
    return null;
  }
  
  if (path.includes('/files/')) {
    return response.json();
  }
  return response.json();
}

async function bitbucketCreateSnippet(username, appPassword, logs) {
  const body = {
    title: 'crt_review_logs.json',
    is_private: true,
    files: {
      'crt_review_logs.json': {
        contents: JSON.stringify(logs, null, 2)
      }
    }
  };
  const snippet = await bitbucketRequest('/snippets', 'POST', username, appPassword, body);
  return {
    workspace: snippet.workspace.slug,
    id: snippet.id
  };
}

async function bitbucketFetchLogs(username, appPassword, workspace, snippetId) {
  const logs = await bitbucketRequest(`/snippets/${workspace}/${snippetId}/files/crt_review_logs.json`, 'GET', username, appPassword);
  return logs;
}

async function bitbucketUpdateLogs(username, appPassword, workspace, snippetId, logs) {
  const body = {
    files: {
      'crt_review_logs.json': {
        contents: JSON.stringify(logs, null, 2)
      }
    }
  };
  await bitbucketRequest(`/snippets/${workspace}/${snippetId}`, 'PUT', username, appPassword, body);
}

// Core Sync Orchestrator
async function triggerCentralizedSync(logsList = null) {
  if (isSyncInProgress) return;
  isSyncInProgress = true;

  let provider = 'none';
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

    provider = config.syncProvider || 'none';
    if (provider === 'none') {
      isSyncInProgress = false;
      return;
    }

    console.log(`Starting two-way sync with ${provider}...`);
    
    if (!logsList) {
      const localData = await chrome.storage.local.get(['pr_review_logs']);
      logsList = localData.pr_review_logs || [];
    }

    let remoteLogs = [];
    let isConnected = false;

    if (provider === 'github') {
      if (!config.githubToken || !config.githubGistId) {
        throw new Error('GitHub sync configured but credentials missing.');
      }
      remoteLogs = await githubFetchLogs(config.githubToken, config.githubGistId);
      isConnected = true;
    } else if (provider === 'bitbucket') {
      if (!config.bitbucketUsername || !config.bitbucketAppPassword || !config.bitbucketSnippetId || !config.bitbucketWorkspace) {
        throw new Error('Bitbucket sync configured but credentials missing.');
      }
      remoteLogs = await bitbucketFetchLogs(
        config.bitbucketUsername,
        config.bitbucketAppPassword,
        config.bitbucketWorkspace,
        config.bitbucketSnippetId
      );
      isConnected = true;
    }

    if (isConnected) {
      const mergedMap = new Map();
      
      if (Array.isArray(remoteLogs)) {
        remoteLogs.forEach(log => {
          if (log && log.id) mergedMap.set(log.id, log);
        });
      }

      logsList.forEach(log => {
        if (log && log.id) {
          if (!mergedMap.has(log.id)) {
            mergedMap.set(log.id, log);
          }
        }
      });

      const mergedLogs = Array.from(mergedMap.values());
      mergedLogs.sort((a, b) => b.timestamp - a.timestamp);

      allLogs = mergedLogs;
      await chrome.storage.local.set({ pr_review_logs: allLogs });

      if (provider === 'github') {
        await githubUpdateLogs(config.githubToken, config.githubGistId, allLogs);
      } else if (provider === 'bitbucket') {
        await bitbucketUpdateLogs(
          config.bitbucketUsername,
          config.bitbucketAppPassword,
          config.bitbucketWorkspace,
          config.bitbucketSnippetId,
          allLogs
        );
      }

      updateSyncStatusBadge(provider, true);
      console.log('Two-way sync completed successfully.');
    }
  } catch (err) {
    console.error('Centralized sync failed:', err);
    updateSyncStatusBadge(provider, false);
  } finally {
    isSyncInProgress = false;
  }
}

// Action: Save and Connect Provider Sync
async function handleSaveSyncConfig() {
  const provider = document.getElementById('syncProvider').value;
  
  if (provider === 'none') {
    await chrome.storage.local.set({ syncProvider: 'none' });
    updateSyncStatusBadge('none', false);
    document.getElementById('syncSetupSection').classList.add('hidden');
    showToast('Sync disabled. Logs kept in local profile.');
    await loadAndRenderHistory();
    return;
  }

  showToast('Connecting and syncing logs...');

  try {
    const localData = await chrome.storage.local.get(['pr_review_logs']);
    const localLogs = localData.pr_review_logs || [];

    if (provider === 'github') {
      const token = document.getElementById('githubToken').value.trim();
      let gistId = document.getElementById('githubGistId').value.trim();

      if (!token) {
        alert('Please enter a GitHub Personal Access Token.');
        return;
      }

      if (!gistId) {
        gistId = await githubCreateGist(token, localLogs);
        document.getElementById('githubGistId').value = gistId;
        showToast('Created private GitHub Gist!');
      }

      await chrome.storage.local.set({
        syncProvider: 'github',
        githubToken: token,
        githubGistId: gistId
      });

    } else if (provider === 'bitbucket') {
      const username = document.getElementById('bitbucketUsername').value.trim();
      let workspace = document.getElementById('bitbucketWorkspace').value.trim();
      const appPassword = document.getElementById('bitbucketAppPassword').value.trim();
      let snippetId = document.getElementById('bitbucketSnippetId').value.trim();

      if (!username || !appPassword) {
        alert('Please enter your Bitbucket username and App Password.');
        return;
      }

      if (!workspace) {
        workspace = username;
      }

      if (!snippetId) {
        const res = await bitbucketCreateSnippet(username, appPassword, localLogs);
        snippetId = res.id;
        workspace = res.workspace;
        document.getElementById('bitbucketSnippetId').value = snippetId;
        document.getElementById('bitbucketWorkspace').value = workspace;
        showToast('Created private Bitbucket Snippet!');
      }

      await chrome.storage.local.set({
        syncProvider: 'bitbucket',
        bitbucketUsername: username,
        bitbucketWorkspace: workspace,
        bitbucketAppPassword: appPassword,
        bitbucketSnippetId: snippetId
      });
    }

    await triggerCentralizedSync(localLogs);
    document.getElementById('syncSetupSection').classList.add('hidden');
    showToast('Sync connected successfully!');
    await loadAndRenderHistory();
  } catch (err) {
    console.error('Failed to configure sync connection:', err);
    alert(`Connection failed: ${err.message}\n\nPlease double check your credentials and scope permissions.`);
  }
}
