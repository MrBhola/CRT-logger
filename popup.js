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
}

// Fetch logs from storage and render them
async function loadAndRenderHistory() {
  console.log('loadAndRenderHistory: Querying chrome.storage.local...');
  try {
    const data = await chrome.storage.local.get(['pr_review_logs']);
    console.log('loadAndRenderHistory: Storage query returned data object:', data);
    allLogs = data.pr_review_logs || [];
    console.log(`loadAndRenderHistory: Successfully loaded ${allLogs.length} logs from storage.`);
    
    // Sort logs by timestamp descending (newest first)
    allLogs.sort((a, b) => b.timestamp - a.timestamp);

    console.log('loadAndRenderHistory: Triggering calculateMetrics...');
    calculateMetrics(allLogs);
    console.log('loadAndRenderHistory: Triggering renderLogs...');
    renderLogs(allLogs);
    console.log('loadAndRenderHistory: Load and render completed.');
  } catch (err) {
    console.error('loadAndRenderHistory: Failed to load review logs from storage:', err);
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
