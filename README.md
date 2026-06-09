# CRT Logger 🕒🚀

A lightweight Chrome Extension (Manifest V3) that automatically tracks active review time, detects approvals, and logs your pull requests on Bitbucket. Perfect for developers, tech leads, and managers who need to keep accurate worklogs for Jira or internal time-tracking sheets.

---

## 🌟 Key Features

*   **⏱️ Active Time Tracking:** Automatically monitors the time you spend reviewing Bitbucket pull requests. The timer intelligently pauses when you switch tabs, minimize Chrome, or become idle (15+ seconds), ensuring your logged time is 100% accurate.
*   **💡 Auto-Approval Detection:** Detects when you click the "Approve" button on a PR. Upon approval, a sleek confirmation modal automatically slides in, prefilled with your review details and elapsed time.
*   **🔍 Jira Key Auto-Detection:** Scans the source branch name, PR title, URL, and page elements to automatically identify and extract Jira ticket keys (e.g., `PROJ-1234`).
*   **📝 Manual Logging:** Missed logging a review or performed it offline? You can easily log pull requests manually using the extension popup.
*   **📊 Flexible Exports & Reporting:** View your weekly and monthly statistics inside the popup. Export logs as **CSV**, **JSON**, or copy a clean, structured **Markdown** table ready to paste directly into Jira comments or worklogs.
*   **🔒 Local & Private:** Your data is yours. The extension stores all review records locally via `chrome.storage.local`. No external APIs, databases, or analytics services are used.

---

## 🛠️ How It Works (Workflow)

```mermaid
graph TD
    A["Open Bitbucket PR Page"] --> B["Timer Starts Automatically"]
    B --> C{"Active Interaction?"}
    C -->|No / Tab Switched / Idle| D["Timer Pauses"]
    C -->|Yes| E["Timer Runs & Widget Updates"]
    E --> F["Click 'Approve' Button"]
    F --> G["Confirm Approval Success"]
    G --> H["Slide-in Logger Modal"]
    H --> I["Save Review Record"]
    I --> J["Stored in Local Storage"]
    J --> K["View stats / Export in Popup"]
```

1.  **Tracker Activation:** The content script (`content.js`) injects a floating timer widget at the bottom-center of any Bitbucket Pull Request page.
2.  **State Management:** The extension listens to interaction events (`mousemove`, `mousedown`, `keypress`, `scroll`) and document visibility status to pause/resume the timer.
3.  **Approval Hook:** The extension scans the DOM for the "Approve" button and watches for the transition to "Unapprove" or "Approved" to confirm a successful action.
4.  **Logging & Storage:** The logger modal runs inside an iframe (`modal.html`), collecting user comments, Jira keys, and elapsed times before sending them to the background service worker (`background.js`) to write to Chrome's local storage.

---

## 📂 File Structure

The project has a clean, zero-dependency architecture:

```text
├── manifest.json       # Extension configuration (Manifest V3)
├── background.js       # Background service worker (listens to URL updates, handles storage writes)
├── content.js          # Injected content script (manages active timer, button hooks, and widget UI)
├── modal.html          # HTML structure for the in-page approval logger modal
├── modal.js            # Controller logic for the approval logger modal
├── popup.html          # Extension toolbar popup interface
├── popup.js            # Controller logic for statistics, exports, and manual logs
├── tailwind.min.css    # Tailwind CSS framework for clean styling
└── CHROMEWEBSTORE.md   # Reference document for Chrome Web Store submissions
```

---

## 🚀 Installation & Setup

Since this extension is in active development, you can run it as an **unpacked developer extension**:

1.  **Clone the Repository:**
    ```bash
    git clone https://github.com/your-username/ReviewLog.git
    cd ReviewLog
    ```
2.  **Open Chrome Extensions:**
    Go to `chrome://extensions/` in your Google Chrome browser.
3.  **Enable Developer Mode:**
    Toggle the **Developer mode** switch in the top-right corner of the extensions page.
4.  **Load Unpacked Extension:**
    Click the **Load unpacked** button in the top-left and select the project directory containing the `manifest.json` file.
5.  **Pin the Extension:**
    Click the extensions puzzle icon in your Chrome toolbar and pin **CRT Logger** for easy access.

---

## 🔄 Centralized Sync (Optional)

By default, CRT Logger stores your logs locally in your browser profile's sandboxed storage (`chrome.storage.local`). If you use multiple browser profiles, different browsers (Chrome, Edge, Brave), or multiple devices, you can optionally configure a centralized remote sync backend:

### Option 1: GitHub Gist
1. Generate a Personal Access Token (PAT) with `gist` scope in your [GitHub Token Settings](https://github.com/settings/tokens).
2. In the CRT Logger popup, click the **Local Profile** badge at the top.
3. Select **GitHub Gist** as the provider, paste your token, and leave Gist ID blank (the extension will automatically create a private Gist containing `crt_review_logs.json` for you). Click **Save & Connect**.
4. Once created, copy the generated **Gist ID** from the configuration panel to connect other browsers/profiles using the same token.

### Option 2: Bitbucket Snippet
1. Generate an App Password in your Bitbucket settings with `snippets:write` and `snippets:read` scopes in your [App Passwords Settings](https://bitbucket.org/account/settings/app-passwords).
2. In the CRT Logger popup, click the **Local Profile** badge at the top.
3. Select **Bitbucket Snippet**, enter your Bitbucket username, workspace slug, and App Password, and leave Snippet ID blank (the extension will automatically create a private snippet for you). Click **Save & Connect**.
4. Once created, copy the generated **Snippet ID** to connect other browser instances.

---

## 💻 Development & Updates

*   **Zero Build Step:** The extension uses vanilla JavaScript (ES6) and pre-compiled CSS. Changes to `content.js`, `popup.js`, or other logic are loaded instantly.
*   **Reloading Changes:**
    *   For changes inside `popup.html`, `popup.js`, or `modal.html`, simply reopen the popup or refresh the page.
    *   For changes inside `background.js` or `content.js`, go to `chrome://extensions/` and click the **Reload (circular arrow)** icon on the extension card, then refresh your active Bitbucket tabs.

### Testing Locally

You can open the background console by clicking on `service worker` in the `chrome://extensions/` card. This is highly useful for debugging events, URL transitions, and local storage updates.

---

## 🔒 Privacy & Data Usage

*   **No Data Transmission:** This extension has a strict no-tracking privacy policy. All data remains within your Chrome instance's sandboxed local storage.
*   **Minimal Permissions:** 
    *   `storage`: Used exclusively to persist your logged PR records and save timer states.
    *   `tabs`: Inspects active tab state changes to ensure the timer works seamlessly within Bitbucket's Single Page Application (SPA) system.

---

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details (if applicable).

---

> [!TIP]
> Keep your logs clean by exporting them at the end of every week or month. Clicking the **Copy Markdown** button in the popup generates a formatted log that you can attach directly to your Jira tasks!
