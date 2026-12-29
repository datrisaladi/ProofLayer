use prooflayer_core::{resolve, scan};
use serde_json::json;
use std::{env, path::Path, process::ExitCode};

fn run() -> Result<(), String> {
    let args: Vec<_> = env::args().skip(1).collect();
    let [command, repo, revision, paths @ ..] = args.as_slice() else {
        return Err("usage: prooflayer-core scan <repo> <base> <path> [path ...]".into());
    };
    if command != "scan" || paths.is_empty() {
        return Err("expected scan <repo> <base> <path> [path ...]".into());
    }
    let repo = Path::new(repo);
    let base = resolve(repo, revision)?;
    let results = scan(repo, &base, paths)?;
    let files: Vec<_> = paths
        .iter()
        .zip(results)
        .map(|(path, fixes)| {
            let fixes: Vec<_> = fixes
                .into_iter()
                .map(|f| {
                    json!({
                        "commit":f.commit, "parent":f.parent, "subject":f.subject
                    })
                })
                .collect();
            json!({"path":path,"fixes":fixes})
        })
        .collect();
    println!("{}", json!({"version":1,"base":base,"files":files}));
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("prooflayer-core: {message}");
            ExitCode::FAILURE
        }
    }
}
