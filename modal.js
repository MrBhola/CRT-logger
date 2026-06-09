// Controller for the injected PR Review Logger modal iframe

let prMetadata = null;
let initialSeconds = 0;

// Listen for metadata sent by the parent content script
window.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'PR_APPROVED_METADATA') {
    prMetadata = event.data.data;
    populateForm(prMetadata);
  }
});

function populateForm(data) {
  if (!data) return;

  // Set form fields
  document.getElementById('jiraKey').value = data.jiraKey || '';
  document.getElementById('repoName').value = data.repo || '';
  document.getElementById('prTitle').value = data.title || '';
  document.getElementById('notes').value = ''; // Reset notes

  // Calculate and set time inputs
  const elapsed = data.elapsedSeconds || 0;
  initialSeconds = elapsed; // Store initial recorded time

  const hours = Math.floor(elapsed / 3600);
  const minutes = Math.floor((elapsed % 3600) / 60);
  const seconds = elapsed % 60;

  document.getElementById('hours').value = hours;
  document.getElementById('minutes').value = minutes;
  document.getElementById('seconds').value = seconds;

  // Set validation state initially
  checkIfTimeAltered();

  // Focus JIRA key input if it's empty, otherwise focus notes
  setTimeout(() => {
    if (!data.jiraKey) {
      document.getElementById('jiraKey').focus();
    } else {
      document.getElementById('notes').focus();
    }
  }, 100);
}

// Check if current form time differs from initially recorded time
function checkIfTimeAltered() {
  const h = parseInt(document.getElementById('hours').value, 10) || 0;
  const m = parseInt(document.getElementById('minutes').value, 10) || 0;
  const s = parseInt(document.getElementById('seconds').value, 10) || 0;
  const currentSeconds = (h * 3600) + (m * 60) + s;

  const notesTextarea = document.getElementById('notes');
  const notesLabel = document.querySelector('label[for="notes"]');

  if (currentSeconds !== initialSeconds) {
    notesTextarea.required = true;
    if (notesLabel) {
      notesLabel.innerText = 'Review Notes (Required - Time altered)';
      notesLabel.style.setProperty('color', '#f87171', 'important');
    }
  } else {
    notesTextarea.required = false;
    if (notesLabel) {
      notesLabel.innerText = 'Review Notes (Optional)';
      notesLabel.style.setProperty('color', '#94a3b8', 'important');
    }
  }
}

// Time Adjustment helpers
function adjustDuration(deltaSeconds) {
  const hInput = document.getElementById('hours');
  const mInput = document.getElementById('minutes');
  const sInput = document.getElementById('seconds');

  const h = parseInt(hInput.value, 10) || 0;
  const m = parseInt(mInput.value, 10) || 0;
  const s = parseInt(sInput.value, 10) || 0;

  let totalSec = (h * 3600) + (m * 60) + s + deltaSeconds;
  if (totalSec < 0) totalSec = 0;

  const newH = Math.floor(totalSec / 3600);
  const newM = Math.floor((totalSec % 3600) / 60);
  const newS = totalSec % 60;

  hInput.value = newH;
  mInput.value = newM;
  sInput.value = newS;

  checkIfTimeAltered();
}

document.getElementById('adjMinus1').addEventListener('click', () => adjustDuration(-60));
document.getElementById('adjPlus1').addEventListener('click', () => adjustDuration(60));

// Add input listeners for direct edits
document.getElementById('hours').addEventListener('input', checkIfTimeAltered);
document.getElementById('minutes').addEventListener('input', checkIfTimeAltered);
document.getElementById('seconds').addEventListener('input', checkIfTimeAltered);

document.getElementById('hours').addEventListener('change', checkIfTimeAltered);
document.getElementById('minutes').addEventListener('change', checkIfTimeAltered);
document.getElementById('seconds').addEventListener('change', checkIfTimeAltered);

// Reset button click
document.getElementById('resetBtn').addEventListener('click', () => {
  document.getElementById('hours').value = 0;
  document.getElementById('minutes').value = 0;
  document.getElementById('seconds').value = 0;
  
  // Inform parent content script to reset its state
  window.parent.postMessage({ type: 'RESET_TIMER' }, '*');

  checkIfTimeAltered();
});

// Cancel / Dismiss button click
document.getElementById('cancelBtn').addEventListener('click', () => {
  window.parent.postMessage({ type: 'CLOSE_MODAL' }, '*');
});

// Form submission (Save Log Request to content.js)
document.getElementById('logForm').addEventListener('submit', (e) => {
  e.preventDefault();

  if (!prMetadata) {
    console.error('No PR metadata available to log.');
    window.parent.postMessage({ type: 'CLOSE_MODAL' }, '*');
    return;
  }

  // Parse time spent
  const h = parseInt(document.getElementById('hours').value, 10) || 0;
  const m = parseInt(document.getElementById('minutes').value, 10) || 0;
  const s = parseInt(document.getElementById('seconds').value, 10) || 0;
  const totalSeconds = (h * 3600) + (m * 60) + s;

  // Create log entry object
  const logEntry = {
    id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    prId: prMetadata.prId,
    title: document.getElementById('prTitle').value.trim(),
    url: prMetadata.url,
    repo: document.getElementById('repoName').value.trim(),
    jiraKey: document.getElementById('jiraKey').value.trim().toUpperCase(),
    timeSpentSeconds: totalSeconds,
    notes: document.getElementById('notes').value.trim(),
    timestamp: Date.now()
  };

  // Request parent content script to handle saving to storage
  window.parent.postMessage({
    type: 'SAVE_LOG_REQUEST',
    data: logEntry
  }, '*');
});
