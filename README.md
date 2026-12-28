# ProofLayer

Review a change in the context of its history. Chronicle shows prior commits for each changed path. ProofLayer compares observations before and after the change. Neither feature estimates whether a person used AI.

## Try it

Use Node 20+ and Git in this directory. No npm install, credentials, model access or server required.

```powershell
node cli.js demo
node --test test.js
node cli.js review ../evalgate HEAD~1 HEAD
node cli.js review ../my-repo main feature evidence.json
```

Open the printed HTML path in a browser. Reports contain source diffs and commit messages. Keep them private. The demo creates a temporary checkout, commits four versions and runs its bundled shipping example. It removes that checkout afterward. The demo IDs therefore describe temporary history.

For local reviews use a trusted local Git clone. Only committed changes are included. The target and head are resolved to commits. The comparison starts at their merge base, like a three-dot diff. No project tests are run by the review command. File history is path-based, limited to eight earlier entries and does not follow renames. Renames appear as deletion and addition. Reviews are capped at 100 changed files and 16 MiB per Git command. The headline is the head commit subject, not a fetched PR title.

## Evidence format

First run without evidence, then use the full **Base** and **Head** IDs printed in the footer. Supply results from the same check suite on both revisions. The optional file must be a changed path. Names must be unique. Use true for pass, false for failure and null for missing. The CLI validates the pairing but cannot authenticate imported results. Exit code indicates report generation success only.

```json
{
  "base": "<full merge-base SHA>",
  "head": "<full proposed SHA>",
  "checks": [
    {
      "name": "Free delivery at threshold",
      "before": true,
      "after": false,
      "file": "shipping.js",
      "detail": "Expected $0, observed $5"
    }
  ]
}
```

## Delivery plan

### 1. Local review (implemented)

Inspect a branch without modifying its working tree. Render self-contained HTML with expandable patches, history and paired results. Highlight pass-to-fail transitions separately from persistent failures and fixes. Demonstrate a regression in a previously fixed boundary case.

### 2. Reproducible verification (next)

Start with one Node project and a fixed reviewer-owned test suite. A coordinator snapshots the merge base and head, records the suite hash, runtime, dependency lock hashes and exact commands, then schedules separate disposable workers. Keep credentials and host mounts out of workers. Disable network during tests, bound time, memory and output, and separate installation from execution. Keep untrusted PR execution disabled until the isolation boundary is validated.

Capture individual test IDs, logs, durations and exit codes. Repeat inconsistent outcomes and mark flaky checks separately. Treat timeouts and setup failures as incomplete. Compare against a seeded set of known regressions, existing failures and clean changes. A report must never call a skipped run a pass.

### 3. Chronicle across files

Index commits, path changes and symbols in SQLite. Follow renames and connect changed lines to their last edits. Show cited hunks, linked issues and historically co-changing files. Distinguish explicit rationale in an issue from inferred intent. Verify with a fixture that moves and renames a function.

### 4. GitHub integration

Use a GitHub App to receive PR open and update events. Verify deliveries, deduplicate jobs, cancel obsolete runs and attach checks to the exact head SHA. Start read-only with local reports. Enable publishing only after configuration. Keep author declarations, known bot accounts and verified agent metadata separate from behavioral results. Missing evidence means unknown.

### 5. Browser and model support

Run the same Playwright flows against both builds. Capture screenshots, traces and console errors with sensitive values redacted. Feed approved excerpts of PR intent, prior fixes and test results to a configurable model. Require a source ID for each factual claim and human approval for proposed checks. A model suggestion never counts as an executed test. Validate by removing evidence and checking that the answer explicitly reports uncertainty.

### 6. Team dashboard

Add a web UI when parallel runs need persistent state. Store run metadata in PostgreSQL and artifacts in private storage with retention controls. Offer a timeline, paired browser replays and links to exact revisions. Track time to review, false alarms and detection rate on known regressions before enabling any merge gate.
