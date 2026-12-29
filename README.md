<div align="center">

# ProofLayer

**Checks a Git branch against past bug fixes in the same repo and shows which ones the new code would break again.**

[![Follow @datrisaladi](https://img.shields.io/badge/Follow-@datrisaladi-181717?style=for-the-badge&logo=github)](https://github.com/datrisaladi)
[![Star this repo](https://img.shields.io/badge/Star-this%20repo-e3b341?style=for-the-badge&logo=github)](https://github.com/datrisaladi/ProofLayer)

[![Node 20+](https://img.shields.io/badge/Node.js-20%2B-5FA04E?logo=nodedotjs&logoColor=white)](package.json)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](python_replay.py)
[![Rust optional](https://img.shields.io/badge/Rust-optional-000000?logo=rust&logoColor=white)](core/Cargo.toml)

[Features](#features) •
[How it works](#how-it-works) •
[Quick start](#quick-start) •
[Evidence format](#evidence-format) •
[Limitations](#limitations)

</div>

## Overview

A refactor can quietly bring back a bug that someone fixed months ago. ProofLayer looks through the history of each changed file, finds earlier fixes, works out inputs that tell the buggy version from the fixed one, and tries those inputs on the old and new code. The result is one HTML report with the diff, the file history and the checks. It does not guess whether a person used AI.

> **Bottom line:** In the built-in demo it finds the one regression that was planted, `shipping(50)`, from a past fix that changed `>` to `>=`. It reads only small, simple functions in JavaScript and Python, and it has not been measured on real projects yet.

## Features

- **Regression checks from history:** each check names the old bug, the fix commit and the result before and after your change.
- **JavaScript and Python:** both can be in the same repo and the same report.
- **No project code is run:** functions are read and interpreted, so your modules and scripts are never loaded.
- **Review page:** expandable diffs and up to eight earlier commits for each changed file (called Chronicle in the report).
- **Your own test results:** you can attach results from any test suite as a JSON file.
- **Optional Rust scanner:** ProofLayer Core searches the history of several files at once. Without it, the JavaScript scanner is used.

### What the demo finds

| Demo | Old bug | Past fix | Proposed change | Check | Result |
|---|---|---|---|---|---|
| JavaScript | `total > 50` charges delivery at exactly $50 | `total >= 50` | goes back to `total > 50` | `shipping(50)` should be 0 | Regression: base 0, head 5 |
| Python | `days < 7` charges a fee on day seven | `days <= 7` | `overdue = days >= 7` | `late_fee(7)` should be 0 | Regression: base 0, head 20 |

Inputs 49 and 51 are dropped in the first demo because the buggy and fixed versions agree on them. In the Python demo a refactor in between keeps the fix, so the tool has to look further back than the last commit.

## How it works

```mermaid
flowchart TD
    A["Base and head branches"] --> B["Find the merge base<br/>and changed files"]
    B --> C["Search each file's history<br/>for fix-like commits"]
    C --> D["Read the code before and after<br/>each fix, plus base and head"]
    D --> E["Interpret simple functions<br/>at number boundaries"]
    E --> F{"Do the buggy and<br/>fixed versions differ?"}
    F -- No --> G["Drop the input"]
    F -- Yes --> H["Try the input<br/>on base and head"]
    H --> I["HTML and JSON report"]
```

1. **Compare:** the review starts at the merge base of the two branches, like a three-dot diff. Only committed changes count.
2. **Search history:** for each changed `.js`, `.mjs` or `.py` file, it searches the last 50 non-merge commits before the merge base. Subjects with words such as fix, bugfix, hotfix, regression or correct are candidates, and the newest six are used.
3. **Read the code:** versions come straight from Git, so no checkout is needed. Acorn parses JavaScript and Python's `ast` module parses Python.
4. **Pick inputs.** Try whole-number boundaries and their neighbors, string and boolean literals, and null or None. Keep inputs that distinguish the bug from the fix. When fixes disagree, use the newer expectation.
5. **Check your change:** the fixed value is the expected result. If the base gives it and the head does not, the check is a regression.

| Status | Base | Head |
|---|---|---|
| Regression | pass | fail |
| Fixed | fail | pass |
| Passed | pass | pass |
| Existing failure | fail | fail |
| Incomplete | one or both could not be observed | |

If no checks were made, the report says "Unverified". An old expectation may no longer apply, so confirm that the requirement still holds before you act on a regression.

## Quick start

**You need:** Git and Node.js 20 or newer. Python 3.10 or newer is needed for Python files, the Python demo and the full test suite (standard library only). Rust is optional.

The commands are the same on Windows, macOS and Linux:

```bash
git clone https://github.com/datrisaladi/ProofLayer.git
cd ProofLayer
npm ci --ignore-scripts
node cli.js demo
```

You should see one `Regression` line for `shipping(50)` and the paths of a `.json` and a `.html` file. Open the HTML file in a browser. The demo builds a small temporary Git repo and deletes it afterwards, so its commit IDs exist only in the report.

## Usage

Run `npm run demo:mixed` to review a checkout refactor. The demo moves a JavaScript file and drops free shipping for students. An equivalent Python refund rewrite still passes. The report shows the buggy result, historical fix, review base and proposed result together.

For automation, run `node cli.js regress REPO BASE HEAD --ci`. The JSON summary includes the verdict, status counts and files without checks. The command returns 2 for a new regression, 3 for missing or incomplete evidence or analysis warnings, 1 for a command error and 0 otherwise. Regressions take precedence over gaps. Existing failures are reported separately. Use `node cli.js demo mixed --ci` to exercise exit 2.

| Command | What it does |
|---|---|
| `node cli.js demo` | JavaScript demo |
| `node cli.js demo python` | Python demo |
| `node cli.js regress REPO BASE HEAD` | Finds past fixes and checks the change against them |
| `node cli.js review REPO BASE HEAD` | Shows only the diff and history |
| `node cli.js review REPO BASE HEAD evidence.json` | Adds your own test results |
| `node --test test.js` | Runs the tests |

For example, to check branch `feature` against `main` in a full local clone:

```bash
node cli.js regress ../my-repo main feature
```

Use committed branch names or commit IDs. Reports are saved in a `reports/` folder inside the folder you run the command from. They contain source diffs and commit messages, so keep them private.

| Variable | Default | Purpose |
|---|---|---|
| `PROOFLAYER_PYTHON` | `python` on Windows, `python3` elsewhere | Path to the Python program |
| `PROOFLAYER_ENGINE` | `auto` | `js` or `rust` forces one history scanner. `auto` uses Rust if it is built |

### Rust scanner (optional)

With stable Rust and Cargo installed:

```bash
npm run core:build
npm run core:verify
npm run core:scan -- . HEAD regress.js review.js
```

`core:build` makes the program that `regress` and `demo` then pick up on their own. `core:verify` also runs the Rust tests and checks that Rust and JavaScript give the same results on one mixed-language history. `core:scan` prints JSON for 1 to 12 paths of any file type. An empty `fixes` list means no commit subject matched.

Core runs up to four Git searches at once and keeps the order of the paths. If an installed scanner fails, the review stops instead of switching to JavaScript. The report names the scanner that was used.

### Evidence format

First run `review` without evidence and copy the full **Base** and **Head** IDs from the bottom of the report. Then give results from the same test suite on both versions. Use `true` for pass, `false` for fail and `null` for missing.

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

Names must be unique. `file` is optional and must be one of the changed files. ProofLayer checks that the IDs match, but it cannot tell whether the results are true.

## Project structure

```
ProofLayer/
├── cli.js                 demo, regress and review commands
├── review.js              reads Git, finds changed files and pairs results
├── history.js             finds past fixes with JavaScript or Rust
├── regress.js             builds checks from past fixes
├── expressions.js         interprets simple JavaScript functions
├── python.js              passes Python source to the helper
├── python_replay.py       interprets simple Python functions
├── report.js              builds the HTML report
├── demo.js                builds the temporary demo repo
├── core/                  optional Rust history scanner
├── test.js                main tests
├── core.integration.js    compares the Rust and JavaScript scanners
└── reports/               created on the first run (not in Git)
```

`demo` and `regress` save an HTML page and a JSON file with the same name. The JSON holds each generated test, the fix commit and its parent, and what the base and head returned. `review` saves only the HTML page.

## Limitations

**What it can read**

- **JavaScript:** top-level functions and `const` arrow functions with one parameter, `const` values, basic arithmetic, ternaries and early returns.
- **Python:** top-level functions without decorators and with one positional parameter, simple assignments, `if`/`elif`/`else`, conditional expressions, chained comparisons, `and`/`or`/`not` and basic arithmetic.
- Cases come from comparisons with the parameter, including JavaScript literal-array membership with includes and Python membership in literal collections. Only simple scalar results are compared.
- Arbitrary calls, imported values, classes, side effects and renamed functions are outside the model. Startup code in a module is ignored.

**What the result means**

- A matching commit subject does not prove there was a bug.
- A clean report does not show that the whole program works. Look for skipped files and incomplete checks.
- Without `--ci`, the exit code only indicates whether report generation succeeded.
- There are no accuracy or speed measurements on real repos yet.

**Limits per run**

- `regress` covers the first 12 supported files and 200 checks, with up to 256,000 characters per file version.
- Python is limited to 12,000 observations and 10 seconds per file.
- A review stops if more than 100 files changed. Output from one Git command is limited to 16 MiB.
- Chronicle follows Git-detected moves. Replay handles moves in the proposed change at 50% similarity and searches for fixes at the merge-base path. Older moves and large rewrites may hide relevant fixes.
- Use only Git clones you trust.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Python unavailable. Set PROOFLAYER_PYTHON ...` in the report | Install Python 3.10+ or set the variable to its full path |
| `ProofLayer Core missing` | Run `npm run core:build`, or unset `PROOFLAYER_ENGINE` |
| `Evidence revisions do not match the merge base and head.` | Copy the full IDs from the bottom of a report made without evidence |
| `Select a smaller change (100 files maximum).` | Choose a base closer to the head |
| No checks were generated | No past fix changed a simple number boundary. This is common and does not mean the change is safe |

## Next steps

- [ ] Run a project's own tests on both versions in separate throwaway workers, with no network and no credentials, and mark flaky or timed-out tests as incomplete
- [ ] Extend the history view across files: follow renames, link changed lines to their last edit, and show files that often change together
- [ ] Add a GitHub App that starts read-only and attaches results to the exact commit

Running code from untrusted pull requests stays off until the worker isolation has been tested. Later ideas are browser checks with Playwright, optional model suggestions that must cite a source and never count as a test, and a team dashboard.

## Author

**Datri Saranya Saladi** ([@datrisaladi](https://github.com/datrisaladi)) · [datri.dev](https://datri.dev)

## Acknowledgements

- [Acorn](https://github.com/acornjs/acorn) parses JavaScript (MIT)
- [serde_json](https://github.com/serde-rs/json) writes the Rust scanner's output (MIT or Apache-2.0)

## License

No license chosen yet. Please ask before reusing it.
