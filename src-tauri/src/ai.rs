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

/// Why the setting doesn't allow this tool, or None when it does. Anything but "read" and "write" counts as off.
fn refusal(access: &str, tool: &str) -> Option<String> {
    let Some(writes) = mcp::tool_writes(tool) else {
        return Some(format!("MilestoneSpace has no tool called {tool}."));
    };
    match access {
        "write" => None,
        "read" if !writes => None,
        "read" => Some("MilestoneSpace is set to read only for AI apps. The user can change it in Settings › AI access.".into()),
        _ => Some("AI access is off in MilestoneSpace. The user can turn it on in Settings › AI access.".into()),
    }
}

/// Runs one request: checks the setting, then waits for the main window's answer.
pub async fn handle(app: &AppHandle, request: Request) -> Reply {
    if let Some(reason) = refusal(&app.state::<SettingsState>().get().ai_access, &request.tool) {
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
    use super::refusal;

    #[test]
    fn access_levels() {
        assert!(refusal("off", "list_tasks").is_some());
        assert!(refusal("something else", "list_tasks").is_some());
        for tool in ["list_projects", "list_tasks", "list_categories", "list_inbox"] {
            assert!(refusal("off", tool).is_some(), "{tool}");
            assert!(refusal("read", tool).is_none(), "{tool}");
        }
        for tool in [
            "add_task", "add_tasks", "update_task", "complete_task", "add_inbox_idea", "inbox_to_task", "create_milestone",
            "update_milestone", "complete_milestone", "create_project", "update_project",
        ] {
            assert!(refusal("read", tool).is_some(), "{tool}");
            assert!(refusal("write", tool).is_none(), "{tool}");
        }
        assert!(refusal("write", "delete_project").is_some());
    }
}
