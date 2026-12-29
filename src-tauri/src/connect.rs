//! The Connect buttons in Settings › AI access: run an AI app's own command that adds MilestoneSpace to its MCP
//! servers. The commands are fixed here and the page only names the app, so nothing else can be run this way.

use std::{
    env,
    ffi::OsString,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::mpsc,
    time::Duration,
};

/// The dev build is a server of its own, so both can be connected. The page's copied commands use the same names.
const SERVER: &str = if cfg!(debug_assertions) { "milestonespace-dev" } else { "milestonespace" };
const TIMEOUT: Duration = Duration::from_secs(60);

/// The apps (ids shared with AiSettings.svelte) and the program each one's command starts with.
const APPS: &[(&str, &str)] =
    &[("claude", "claude"), ("codex", "codex"), ("opencode", "opencode"), ("antigravity", "agy"), ("vscode", "code")];

/// What adds (or updates) the server in an app.
fn add_args(app: &str, helper: &str) -> Vec<String> {
    let json;
    let args: Vec<&str> = match app {
        "claude" => vec!["mcp", "add", "--scope", "user", SERVER, helper, "mcp"],
        "codex" => vec!["mcp", "add", SERVER, "--", helper, "mcp"],
        "opencode" => vec!["mcp", "add", SERVER, "--global", "--", helper, "mcp"],
        "antigravity" => vec!["mcp", "add", SERVER, helper, "mcp"],
        "vscode" => {
            json = serde_json::json!({ "name": SERVER, "type": "stdio", "command": helper, "args": ["mcp"] }).to_string();
            vec!["--add-mcp", &json]
        }
        _ => vec![],
    };
    args.into_iter().map(String::from).collect()
}

/// PATH, then the usual install folders: a program installed after MilestoneSpace started isn't on its PATH yet.
fn folders() -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> = env::var_os("PATH").map(|p| env::split_paths(&p).collect()).unwrap_or_default();
    for (base, rest) in [
        ("APPDATA", "npm"),
        ("USERPROFILE", ".local\\bin"),
        ("USERPROFILE", ".opencode\\bin"),
        ("LOCALAPPDATA", "Microsoft\\WinGet\\Links"),
        ("LOCALAPPDATA", "Programs\\Microsoft VS Code\\bin"),
        ("ProgramFiles", "Microsoft VS Code\\bin"),
        ("ProgramFiles", "nodejs"),
    ] {
        if let Some(base) = env::var_os(base) {
            folders.push(Path::new(&base).join(rest));
        }
    }
    folders.retain(|f| f.is_absolute());
    folders
}

/// A program to start, with the arguments that go before ours.
struct Program {
    path: PathBuf,
    first: Vec<PathBuf>,
}

fn find(program: &str, folders: &[PathBuf]) -> Option<Program> {
    folders.iter().flat_map(|f| ["exe", "cmd"].map(|ext| f.join(format!("{program}.{ext}")))).filter(|p| p.is_file()).find_map(|path| {
        if program == "code" {
            vscode(&path)
        } else {
            Some(Program { path, first: vec![] })
        }
    })
}

/// What VS Code's code.cmd starts: Code.exe with a cli.js. Going through code.cmd loses the quotes in the JSON. Cursor
/// has a code.cmd too, but no Code.exe.
fn vscode(launcher: &Path) -> Option<Program> {
    let root = launcher.parent()?.parent()?;
    let script = std::fs::read_to_string(launcher).ok()?;
    let cli = script.split('"').find(|part| part.ends_with("cli.js"))?.strip_prefix("%~dp0..\\")?;
    let (path, cli) = (root.join("Code.exe"), root.join(cli));
    (path.is_file() && cli.is_file()).then(|| Program { path, first: vec![cli] })
}

/// Runs a program without a window. What it printed, as the error if it failed.
fn run(program: &Program, args: &[String], folders: &[PathBuf]) -> Result<(), String> {
    let mut command = Command::new(&program.path);
    // VS Code's Code.exe only acts as its command line with this one; the others ignore it.
    command.env("ELECTRON_RUN_AS_NODE", "1").env_remove("VSCODE_DEV");
    command.args(&program.first).args(args).env("NO_COLOR", "1").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // npm's launchers look for node on the PATH.
    command.env("PATH", env::join_paths(folders).unwrap_or_else(|_| env::var_os("PATH").unwrap_or(OsString::new())));
    // Not the app's own folder: some of these also read settings of the folder they start in.
    if let Some(home) = env::var_os("USERPROFILE") {
        command.current_dir(home);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let child = command.spawn().map_err(|e| e.to_string())?;
    let (done, result) = mpsc::channel();
    std::thread::spawn(move || done.send(child.wait_with_output()));
    let output = result.recv_timeout(TIMEOUT).map_err(|_| "It took too long to answer.".to_string())?.map_err(|e| e.to_string())?;
    if output.status.success() {
        return Ok(());
    }
    let text = [output.stderr, output.stdout].map(|b| String::from_utf8_lossy(&b).trim().to_string());
    Err(text.into_iter().find(|t| !t.is_empty()).unwrap_or_else(|| "It didn't say why.".into()))
}

fn connect(app: &str, program: &Program, helper: &str, folders: &[PathBuf]) -> Result<(), String> {
    let args = add_args(app, helper);
    match run(program, &args, folders) {
        // Claude Code is the only one that won't replace an entry, which may have an old path.
        Err(e) if app == "claude" && e.contains("already exists") => {
            run(program, &["mcp", "remove", "--scope", "user", SERVER].map(String::from), folders)?;
            run(program, &args, folders)
        }
        result => result,
    }
}

/// The apps whose command is on this computer.
#[tauri::command]
pub async fn ai_connectable() -> Vec<&'static str> {
    let folders = folders();
    APPS.iter().filter(|(_, program)| find(program, &folders).is_some()).map(|(app, _)| *app).collect()
}

#[tauri::command]
pub async fn ai_connect(app: String) -> Result<(), String> {
    let (_, program) = APPS.iter().find(|(id, _)| *id == app).ok_or("Unknown app")?;
    let helper = crate::ai::ai_helper_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let folders = folders();
        let program = find(program, &folders).ok_or_else(|| format!("The {program} command wasn't found."))?;
        connect(&app, &program, &helper, &folders)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_app_has_a_command() {
        for (app, _) in APPS {
            let args = add_args(app, "C:\\My App\\M.exe").join(" ");
            assert!(args.contains(SERVER) && args.contains("M.exe"), "{app}: {args}");
        }
    }

    /// Runs the real programs, so only by hand, with CONNECT_TEST_DIR set and every app's settings folder pointed there
    /// (CLAUDE_CONFIG_DIR, CODEX_HOME, XDG_CONFIG_HOME). Twice each, the second time with a new path.
    #[test]
    #[ignore]
    fn real_apps() {
        let dir = env::var("CONNECT_TEST_DIR").expect("CONNECT_TEST_DIR");
        for name in ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME"] {
            assert!(env::var(name).is_ok_and(|v| v.starts_with(&dir)), "{name} isn't a test folder");
        }
        let folders = folders();
        for (app, name) in APPS {
            let Some(program) = find(name, &folders) else {
                println!("{app}: not found");
                continue;
            };
            for helper in ["C:\\Old App\\M.exe", "C:\\New & 100% App\\M.exe"] {
                let result = if *app == "vscode" {
                    let mut args = vec!["--user-data-dir".to_string(), format!("{dir}\\vscode")];
                    args.extend(add_args(app, helper));
                    run(&program, &args, &folders)
                } else {
                    connect(app, &program, helper, &folders)
                };
                println!("{app} ({}): {result:?}", program.path.display());
                assert!(result.is_ok());
            }
        }
    }
}
