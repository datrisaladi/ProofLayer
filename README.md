# ProofLayer

Review a change in the context of its history. Chronicle shows prior commits for each changed path. ProofLayer compares observations before and after the change. Neither feature estimates whether a person used AI.

## Try it

Use Node 20+ and Git in this directory. Python reviews, the Python demo and the full test suite also use Python 3.10+ with only its standard library. Install the locked JavaScript parser once. No credentials, model access or server required.

```powershell
npm ci --ignore-scripts
node cli.js demo
npm run demo:python
node --test test.js
node cli.js regress ../my-repo main feature
node cli.js review ../evalgate HEAD~1 HEAD
node cli.js review ../my-repo main feature evidence.json
```

Open the printed HTML path in a browser. Reports contain source diffs and commit messages. Keep them private. The demo creates a temporary checkout, commits four versions and runs the same historical generator as regress. It removes that checkout afterward. The demo IDs therefore describe temporary history.

## ProofLayer Core

Core is an optional Rust CLI for finding historical fixes. From this directory, with stable Rust and Cargo on PATH, run:

```powershell
npm run core:verify
npm run core:scan -- . HEAD regress.js review.js
npm run demo:python
```

The verification command builds the release executable, runs Rust unit tests and compares Rust and JavaScript outputs on the same mixed Python/JavaScript Git history. The scan command prints JSON with the resolved base ID, file paths and candidate fixes. An empty fixes list means no matching subjects were found for that path. For a standalone scan, pass 1–12 paths relative to the repository root and a base revision. The CLI accepts any file type for history lookup. Behavioral replay still targets JavaScript and Python.

The regression and demo commands automatically use the release executable under `core/target/release` when present. Build or refresh it with `npm run core:build`. Set `PROOFLAYER_ENGINE` to `js` to force JavaScript or `rust` to require Core. Auto mode falls back to JavaScript if the binary is absent. Failures from an installed scanner stop the review. The HTML summary and JSON engine field identify the scanner.

Core resolves the base once, runs up to four Git history queries concurrently and preserves input order. It searches the last 50 non-merge commits per path for fix-related words, excludes root commits and reports the fix SHA, parent and subject. The regression engine selects up to six fixes per path for behavioral replay. A matching subject alone cannot establish that a bug occurred.

## Generate regression tests from history

Run `npm run regress -- ../my-repo main feature` against a trusted local clone with full history. Use committed branch names or SHAs. No checkout is required. HTML and JSON are saved together under reports/. The JSON contains generated test specifications, the fix and its parent, and observations at the merge base and proposed head.

1. For each changed JavaScript or Python path, search the last 50 non-merge commits reachable from the merge base. Pick up to six recent fix-like subjects (fix, bugfix, hotfix, regression, correct and selected variants). Candidate selection is heuristic.
2. Read snapshots in one Git batch per path and parse them with Acorn or Python's ast module. For each matching function, try integer comparison thresholds and their immediate neighbors from both versions. Keep an input only when the two return values differ. Prefer the most recent matching expectation for duplicate inputs.
3. Use the fixed value as the expected result. Interpret the same input against the base and head. A pass becoming a failure is a regression against that historical expectation. Confirm that the old requirement still applies before acting. Unsupported or missing observations are incomplete. No generated checks means unverified.
4. Inspect the evidence. For example, the demo discovers shipping(50) from a change from > to >=. The parent returns 5 and the fix returns 0. The base returns 0 and the proposed refactor returns 5. Inputs 49 and 51 are discarded because they cannot distinguish the fix.

## Python replay

Use the same `regress` command for Python and mixed-language repositories. On Windows the helper uses `python`, elsewhere `python3`. Set `PROOFLAYER_PYTHON` to an executable path if needed. A missing interpreter is recorded in the report when Python replay is requested.

The Python demo builds a four-commit billing history. A fix extends the grace period through day seven. A later refactor preserves the fix, then a proposed change charges a fee one day early. The generated case `late_fee(7)` expects 0 at the merge base and observes 20 on the head. The JSON artifact identifies the original bug, historical fix and both reviewed revisions.

The helper processes a batch of UTF-8 source snapshots as JSON on stdin. It supports undecorated top-level functions with one positional parameter, simple local assignments, if/elif/else, conditional expressions, chained comparisons, boolean operations and basic numeric arithmetic. Explicit None results are recorded as a value of null. A missing observation is a null observation without a value field. Python replay is capped at 12,000 observations and 10 seconds per path.

## Coverage limits

JavaScript supports top-level named single-argument functions and const arrows, local constants, basic arithmetic, ternaries and early return guards. Both languages use integer literals compared directly with the parameter to discover boundaries. Only simple scalar results are compared. Calls, imported values, classes, side effects and renamed functions are outside the model. The analyzers interpret selected function logic without loading target modules or running their scripts. They ignore module initialization and cannot verify full application behavior. Use trusted clones. The first 12 changed .js/.mjs/.py paths, 256,000 source characters per snapshot and 200 checks are the limits. The CLI exit status describes report generation success. Check the report for skipped paths and incomplete results.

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

### 2. Reproducible verification (historical interpreter implemented, isolated workers next)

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
