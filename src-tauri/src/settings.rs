//! App settings, saved as JSON next to the database (settings.json, or settings-dev.json for the
//! dev build so the two never share settings). The frontend (src/lib/settings.svelte.ts) owns
//! almost every field; Rust only reads the ones it acts on and keeps the rest as they are.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{path::PathBuf, sync::Mutex};

const FILE_NAME: &str = if cfg!(debug_assertions) { "settings-dev.json" } else { "settings.json" };

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Closing the main window hides it to the tray. Off: closing it quits the app.
    pub close_to_tray: bool,
    /// When started with Windows, stay in the tray instead of showing the window.
    pub start_minimized: bool,
    /// Custom quick capture keys, e.g. "Ctrl+Shift+K". None: the build's default.
    pub quick_capture_keys: Option<String>,
    /// The Today widget (route /widget) is shown, also after a restart.
    pub show_widget: bool,
    /// The widget stays above other windows. Off: it sits on the desktop, behind them.
    pub widget_on_top: bool,
    /// AI apps may use the app through the MCP helper (ai.rs).
    pub ai_enabled: bool,
    /// What they may do then, besides seeing projects, milestones and tasks: ids from ai::PERMISSIONS.
    pub ai_permissions: Vec<String>,
    /// Every other setting, kept as the frontend sent it.
    #[serde(flatten)]
    pub other: Map<String, Value>,
}

/// The same as in src/lib/aiPermissions.ts. Notes, links and deleting are only ever turned on by the user.
const DEFAULT_AI_PERMISSIONS: [&str; 4] = ["see_inbox", "change_tasks", "change_projects", "change_inbox"];

/// 0.4.0-beta.1 had one setting instead, `ai_access`: "off", "read" or "write".
fn upgrade(mut settings: Settings) -> Settings {
    match settings.other.remove("ai_access").as_ref().and_then(Value::as_str) {
        Some("read") => {
            settings.ai_enabled = true;
            settings.ai_permissions = vec!["see_inbox".into()];
        }
        Some("write") => settings.ai_enabled = true,
        _ => {}
    }
    settings
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            close_to_tray: true,
            start_minimized: true,
            quick_capture_keys: None,
            show_widget: false,
            widget_on_top: false,
            ai_enabled: false,
            ai_permissions: DEFAULT_AI_PERMISSIONS.map(String::from).into(),
            other: Map::new(),
        }
    }
}

pub struct SettingsState {
    path: PathBuf,
    current: Mutex<Settings>,
}

impl SettingsState {
    /// Reads the settings file in `dir`. A missing or unreadable file gives the defaults.
    pub fn load(dir: PathBuf) -> Self {
        let path = dir.join(FILE_NAME);
        let current = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| match serde_json::from_str(&text) {
                Ok(settings) => Some(upgrade(settings)),
                Err(e) => {
                    eprintln!("Couldn't read {}: {e}. Using the default settings.", path.display());
                    None
                }
            })
            .unwrap_or_default();
        Self { path, current: Mutex::new(current) }
    }

    pub fn get(&self) -> Settings {
        self.current.lock().unwrap().clone()
    }

    /// Changes the settings and writes the file (to a temporary file first, so a crash
    /// halfway through never leaves a broken settings file).
    pub fn update(&self, change: impl FnOnce(&mut Settings)) -> Result<(), String> {
        let mut current = self.current.lock().unwrap();
        change(&mut current);
        let text = serde_json::to_string_pretty(&*current).map_err(|e| e.to_string())?;
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, text).map_err(|e| format!("Couldn't save the settings: {e}"))?;
        std::fs::rename(&tmp, &self.path).map_err(|e| format!("Couldn't save the settings: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(json: &str) -> Settings {
        upgrade(serde_json::from_str(json).unwrap())
    }

    #[test]
    fn old_ai_access() {
        let off = read(r#"{ "ai_access": "off", "accent": "blue" }"#);
        assert!(!off.ai_enabled && off.ai_permissions == DEFAULT_AI_PERMISSIONS);
        assert!(off.other.contains_key("accent") && !off.other.contains_key("ai_access"));
        let see = read(r#"{ "ai_access": "read" }"#);
        assert!(see.ai_enabled && see.ai_permissions == ["see_inbox"]);
        let change = read(r#"{ "ai_access": "write" }"#);
        assert!(change.ai_enabled && change.ai_permissions == DEFAULT_AI_PERMISSIONS);
        assert!(!read("{}").ai_enabled);
        // Saved and read again: the user's own choice stays.
        let own = read(r#"{ "ai_enabled": true, "ai_permissions": [] }"#);
        let again = read(&serde_json::to_string(&own).unwrap());
        assert!(again.ai_enabled && again.ai_permissions.is_empty());
    }
}
