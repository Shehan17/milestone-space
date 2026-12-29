//! AI access (Settings › AI access): requests from the MCP helper (mcp.rs) are checked against the user's setting
//! here and passed to the main window, which runs them through db.ts (src/lib/ai.ts) like any other change.

use crate::{mcp, settings::SettingsState};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::oneshot;

/// The main window listens to this one (src/lib/ai.ts).
const REQUEST_EVENT: &str = "ai-request";
const ANSWER_TIMEOUT: Duration = Duration::from_secs(20);

/// What goes through the pipe to the app, as one line of JSON.
#[derive(Serialize, Deserialize)]
pub struct Request {
    pub tool: String,
    #[serde(default)]
    pub args: Map<String, Value>,
}

/// What comes back, also one line: the tool's result as JSON text, or a message the AI can read.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Reply {
    Ok(String),
    Error(String),
}

#[derive(Default)]
pub struct AiRequests {
    next_id: AtomicU64,
    waiting: Mutex<HashMap<u64, oneshot::Sender<Reply>>>,
}

/// The switches in Settings › AI access: id, and what the page calls it. The same ids as in src/lib/aiPermissions.ts.
/// Seeing projects, milestones and tasks has none: it comes with AI access itself.
pub const PERMISSIONS: &[(&str, &str)] = &[
    ("see_inbox", "Inbox ideas: See"),
    ("see_notes", "Project notes: See"),
    ("see_links", "Project links: See"),
    ("change_projects", "Projects and milestones: Change"),
    ("change_tasks", "Tasks: Change"),
    ("change_inbox", "Inbox ideas: Change"),
    ("change_notes", "Project notes: Change"),
    ("change_links", "Project links: Change"),
    ("delete_projects", "Projects and milestones: Delete"),
    ("delete_tasks", "Tasks: Delete"),
    ("delete_inbox", "Inbox ideas: Delete"),
    ("delete_notes", "Project notes: Delete"),
    ("delete_links", "Project links: Delete"),
];

/// Not a tool: the helper asks with it which tools to offer.
pub const LIST_ALLOWED: &str = "$allowed_tools";

/// The switches a tool needs that are off.
fn missing<'a>(granted: &[String], needs: &'a [&'a str]) -> impl Iterator<Item = &'a str> {
    needs.iter().copied().filter(|need| !granted.iter().any(|g| g == need))
}

/// The tools to offer. All of them while AI access is off: calling one then tells the AI how to turn it on, and most AI
/// apps read the list only when they connect.
fn allowed_tools(enabled: bool, granted: &[String]) -> Vec<&'static str> {
    mcp::tools().filter(|(_, needs)| !enabled || missing(granted, needs).next().is_none()).map(|(name, _)| name).collect()
}

/// Why the settings don't allow this tool, or None when they do.
fn refusal(enabled: bool, granted: &[String], tool: &str) -> Option<String> {
    let Some((_, needs)) = mcp::tools().find(|(name, _)| *name == tool) else {
        return Some(format!("MilestoneSpace has no tool called {tool}."));
    };
    if !enabled {
        return Some("AI access is off in MilestoneSpace. The user can turn it on in Settings › AI access.".into());
    }
    let off: Vec<String> = missing(granted, needs)
        .map(|id| format!("“{}”", PERMISSIONS.iter().find(|p| p.0 == id).map_or(id, |p| p.1)))
        .collect();
    (!off.is_empty()).then(|| {
        format!("The user hasn't allowed this. Only they can, in MilestoneSpace under Settings › AI access: {}.", off.join(", "))
    })
}

/// Runs one request: checks the setting, then waits for the main window's answer.
pub async fn handle(app: &AppHandle, request: Request) -> Reply {
    let settings = app.state::<SettingsState>().get();
    if request.tool == LIST_ALLOWED {
        return Reply::Ok(serde_json::json!(allowed_tools(settings.ai_enabled, &settings.ai_permissions)).to_string());
    }
    if let Some(reason) = refusal(settings.ai_enabled, &settings.ai_permissions, &request.tool) {
        return Reply::Error(reason);
    }
    if let Some(reason) = mcp::unknown_argument(&request.tool, &request.args) {
        return Reply::Error(reason);
    }
    let requests = app.state::<AiRequests>();
    let id = requests.next_id.fetch_add(1, Ordering::Relaxed);
    let (sender, answer) = oneshot::channel();
    requests.waiting.lock().unwrap().insert(id, sender);

    // The main window skips it after this: by then the AI has been told there was no answer, and may try again.
    let expires_at = (SystemTime::now() + ANSWER_TIMEOUT).duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
    let payload = serde_json::json!({ "id": id, "tool": request.tool, "args": request.args, "expires_at": expires_at });
    let sent = app.emit_to("main", REQUEST_EVENT, payload);
    let reply = match sent {
        Ok(()) => tokio::time::timeout(ANSWER_TIMEOUT, answer).await.ok().and_then(Result::ok),
        Err(_) => None,
    };
    requests.waiting.lock().unwrap().remove(&id);
    reply.unwrap_or_else(|| {
        Reply::Error(
            "MilestoneSpace didn't answer. It may still be starting. If this was a change, check whether it was made before trying again."
                .into(),
        )
    })
}

/// Why AI apps can't connect right now, or None (mcp::listen keeps trying). Settings › AI access shows it.
#[derive(Default)]
pub struct AiListener(Mutex<Option<String>>);

const LISTENER_EVENT: &str = "ai-listener";

pub fn set_listener_error(app: &AppHandle, error: Option<String>) {
    *app.state::<AiListener>().0.lock().unwrap() = error.clone();
    let _ = app.emit_to("main", LISTENER_EVENT, error);
}

#[tauri::command]
pub fn ai_listener_error(listener: State<AiListener>) -> Option<String> {
    listener.0.lock().unwrap().clone()
}

/// The main window's answer to an "ai-request".
#[tauri::command]
pub fn ai_respond(requests: State<AiRequests>, id: u64, reply: Reply) {
    // Gone after the timeout: nobody is waiting any more.
    if let Some(sender) = requests.waiting.lock().unwrap().remove(&id) {
        let _ = sender.send(reply);
    }
}

/// The program an AI app has to start (with the argument `mcp`), for the setup text in Settings.
#[tauri::command]
pub fn ai_helper_path() -> Result<String, String> {
    let path = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What each tool needs, written out again, so a slip in mcp.rs doesn't quietly open something.
    const EXPECTED: &[(&str, &[&str])] = &[
        ("list_projects", &[]),
        ("list_tasks", &[]),
        ("list_categories", &[]),
        ("list_inbox", &["see_inbox"]),
        ("list_notes", &["see_notes"]),
        ("list_links", &["see_links"]),
        ("add_task", &["change_tasks"]),
        ("add_tasks", &["change_tasks"]),
        ("update_task", &["change_tasks"]),
        ("complete_task", &["change_tasks"]),
        ("add_inbox_idea", &["change_inbox"]),
        ("inbox_to_task", &["see_inbox", "change_inbox", "change_tasks"]),
        ("create_milestone", &["change_projects"]),
        ("update_milestone", &["change_projects"]),
        ("complete_milestone", &["change_projects"]),
        ("create_project", &["change_projects"]),
        ("update_project", &["change_projects"]),
        ("add_note", &["see_notes", "change_notes"]),
        ("update_note", &["see_notes", "change_notes"]),
        ("add_link", &["see_links", "change_links"]),
        ("update_link", &["see_links", "change_links"]),
        ("delete_link", &["see_links", "delete_links"]),
        ("delete_task", &["delete_tasks"]),
        ("delete_idea", &["see_inbox", "delete_inbox"]),
        ("delete_note", &["see_notes", "delete_notes"]),
        ("delete_milestone", &["delete_projects"]),
        ("delete_project", &["delete_projects"]),
    ];

    /// Every tool against every combination of switches.
    #[test]
    fn permissions() {
        assert_eq!(mcp::tools().count(), EXPECTED.len());
        for combination in 0..1usize << PERMISSIONS.len() {
            let granted: Vec<String> =
                PERMISSIONS.iter().enumerate().filter(|(i, _)| combination >> i & 1 == 1).map(|(_, p)| p.0.into()).collect();
            let offered = allowed_tools(true, &granted);
            for (tool, needs) in EXPECTED {
                let allowed = needs.iter().all(|need| granted.iter().any(|g| g == need));
                assert_eq!(refusal(true, &granted, tool).is_none(), allowed, "{tool} with {granted:?}");
                assert_eq!(offered.contains(tool), allowed, "{tool} with {granted:?}");
                assert!(refusal(false, &granted, tool).is_some(), "{tool} while off");
            }
        }
        let all: Vec<String> = PERMISSIONS.iter().map(|p| p.0.into()).collect();
        assert!(refusal(true, &all, "delete_everything").is_some());
        assert!(refusal(true, &["anything".into()], "add_task").is_some());
    }

    /// The Settings page has the same switches.
    #[test]
    fn same_switches_as_the_page() {
        let page = include_str!("../../src/lib/aiPermissions.ts");
        let ids = page.split_once("export type AiPermission =").unwrap().1.split_once(';').unwrap().0;
        let ids: Vec<&str> = ids.split('"').skip(1).step_by(2).collect();
        assert_eq!(ids.len(), PERMISSIONS.len());
        assert!(PERMISSIONS.iter().all(|p| ids.contains(&p.0)));
    }
}
