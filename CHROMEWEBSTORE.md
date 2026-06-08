# Chrome Web Store Listing — Bitbucket PR Review Logger

> Last Updated: 2026-05-27

## Store Listing

**Extension Name**
Bitbucket PR Review Logger

**Short Description**
Automatically tracks active review time and logs approved pull requests on Bitbucket for Jira worklogs.

**Detailed Description**
Streamline your engineering workflow with the Bitbucket PR Review Logger. 

If you are a developer or lead who reviews pull requests, you know how hard it is to track time spent across multiple code reviews. This extension automates that process so you can accurately log your review times on monthly Jira sub-tasks.

Key Features:
- **Active Time Tracking:** Automatically tracks time spent on Bitbucket pull request tabs. The timer automatically pauses when you switch tabs or lose focus, ensuring you only log active review time.
- **Auto-Approval Detection:** Detects when you click "Approve" on a PR. Once confirmed, a modal pops up with your tracked time and metadata prefilled.
- **Jira Key Auto-Detection:** Scans the PR title, branch name, and page links to extract Jira ticket keys (e.g. ABC-123) and prefills them.
- **Manual Logging:** Missed tracking or reviewed on another machine? Log a review manually inside the extension popup.
- **Flexible Exports:** Export your records as CSV, JSON, or copy a beautifully structured Markdown summary to attach to your Jira log tasks.

How to Use:
1. Open any Pull Request page on Bitbucket. The active timer will start automatically.
2. Review the code. If you switch tabs or minimize the window, the timer pauses.
3. Click the "Approve" button.
4. A sleek popup will slide in. Review the automatically calculated time, add any optional comments, confirm the Jira key, and click "Save".
5. Click the extension icon in your Chrome toolbar to view history, check monthly stats, or export logs.

Privacy Note:
All data is stored locally on your device via Chrome Local Storage. No external servers or API calls are used. Your codebase details and times never leave your machine.

**Category**
Developer Tools

**Single Purpose**
Automatically tracks active review times and logs approved pull requests on Bitbucket.

**Primary Language**
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon | 128×128 PNG | ⬜ Not created | (User will add later) |
| Screenshot 1 | 1280×800 | ⬜ Not created | (User will add later) |
| Screenshot 2 | 1280×800 | ⬜ Not created | (User will add later) |

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Required to locally store pull request review log histories (such as title, JIRA keys, notes, and duration) and active timer states across page refreshes. |
| `tabs` | permissions | Required to inspect active tab states and tab updates in background.js to detect when Bitbucket changes pull request pages inside its Single Page Application framework. |
| `https://bitbucket.org/*` | host_permissions | Required to inject content scripts to run timers and detect Approve button events on Bitbucket Cloud pull request pages. |
| `https://*.bitbucket.org/*` | host_permissions | Required to inject content scripts to run timers and detect Approve button events on self-hosted or enterprise Bitbucket domains matching the bitbucket.org pattern. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL**
(Optional - No data is collected or transmitted off the user's device)

## Distribution

**Visibility**: Public
**Regions**: All regions
**Pricing**: Free

## Developer Info

**Publisher Name**
Bhola Khawas

**Contact Email**
(User to update)

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.0 | 2026-05-27 | Initial release. Added active time tracking, Bitbucket approval hooks, and Jira markdown exports. | Draft |
