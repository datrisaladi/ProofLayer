//! Read-only history mining. Git does path traversal so merge simplification
//! stays consistent with the JavaScript engine's per-file history.
use std::path::Path;
use std::process::Command;
use std::thread;

pub const MAX_FILES: usize = 12;
const MAX_WORKERS: usize = 4;

#[derive(Debug, PartialEq, Eq)]
pub struct Fix {
    pub commit: String,
    pub parent: String,
    pub subject: String,
}

fn is_fix(subject: &str) -> bool {
    subject
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
        .any(|word| {
            matches!(
                word.to_ascii_lowercase().as_str(),
                "fix"
                    | "fixes"
                    | "fixed"
                    | "fixing"
                    | "bugfix"
                    | "hotfix"
                    | "regression"
                    | "correct"
                    | "corrected"
                    | "corrects"
            )
        })
}

fn oid(text: &str) -> bool {
    matches!(text.len(), 40 | 64) && text.bytes().all(|b| b.is_ascii_hexdigit())
}

fn parse_log(log: &str) -> Result<Vec<Fix>, String> {
    let mut fixes = Vec::new();
    for line in log.lines() {
        let Some((commit, rest)) = line.split_once('\t') else {
            return Err("unexpected Git history record".into());
        };
        let Some((parent, subject)) = rest.split_once('\t') else {
            return Err("missing subject separator".into());
        };
        if parent.is_empty() || !is_fix(subject) {
            continue;
        }
        if !oid(commit) || !oid(parent) {
            return Err("invalid commit or parent ID".into());
        }
        fixes.push(Fix {
            commit: commit.into(),
            parent: parent.into(),
            subject: subject.into(),
        });
    }
    Ok(fixes)
}

fn git(repo: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .current_dir(repo)
        .arg("--literal-pathspecs")
        .args(args)
        .output()
        .map_err(|e| format!("cannot run Git: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned());
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn resolve(repo: &Path, revision: &str) -> Result<String, String> {
    let output = git(
        repo,
        &[
            "rev-parse",
            "--verify",
            "--end-of-options",
            &format!("{revision}^{{commit}}"),
        ],
    )?;
    let sha = output.trim();
    if !oid(sha) {
        return Err("expected a full Git commit ID".into());
    }
    Ok(sha.to_owned())
}

pub fn scan(repo: &Path, base: &str, paths: &[String]) -> Result<Vec<Vec<Fix>>, String> {
    if !oid(base) || paths.is_empty() || paths.len() > MAX_FILES {
        return Err(format!("expected a commit ID and 1 to {MAX_FILES} paths"));
    }
    // A worker processes every nth file. Restore request order after joining.
    let workers = paths.len().min(MAX_WORKERS);
    let mut results: Vec<Vec<Fix>> = (0..paths.len()).map(|_| Vec::new()).collect();
    thread::scope(|scope| -> Result<(), String> {
        let handles: Vec<_> = (0..workers)
            .map(|worker| {
                scope.spawn(move || -> Result<_, String> {
                    let mut batch = Vec::new();
                    for index in (worker..paths.len()).step_by(workers) {
                        let log = git(
                            repo,
                            &[
                                "log",
                                "-50",
                                "--no-merges",
                                "--no-show-signature",
                                "--format=%H%x09%P%x09%s",
                                base,
                                "--",
                                &paths[index],
                            ],
                        )?;
                        batch.push((index, parse_log(&log)?));
                    }
                    Ok(batch)
                })
            })
            .collect();
        for handle in handles {
            for (index, fixes) in handle.join().map_err(|_| "history worker failed")?? {
                results[index] = fixes;
            }
        }
        Ok(())
    })?;
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_fix_words_only() {
        for keyword in [
            "Fix",
            "fIXES",
            "fixed",
            "fixing",
            "bugfix",
            "hotfix",
            "regression",
            "correct",
            "corrected",
            "corrects",
        ] {
            assert!(is_fix(&format!("api: {keyword}(billing) #42")));
        }
        for other in [
            "prefix",
            "fixup!",
            "bugfixes",
            "correctness",
            "fix_me",
            "feature",
        ] {
            assert!(!is_fix(other));
        }
    }

    #[test]
    fn retains_subject_and_skips_root() {
        let a = "a".repeat(40);
        let b = "b".repeat(40);
        let log = format!("{a}\t{b}\tFix café\torder #12\n{b}\t\tFix initial setup\n");
        let fixes = parse_log(&log).unwrap();
        assert_eq!(
            fixes,
            vec![Fix {
                commit: a,
                parent: b,
                subject: "Fix café\torder #12".into()
            }]
        );
    }

    #[test]
    fn rejects_malformed_records() {
        assert!(parse_log("unknown output").is_err());
        assert!(parse_log("a\tb\tfix").is_err());
        assert!(oid(&"a".repeat(64)));
    }
}
