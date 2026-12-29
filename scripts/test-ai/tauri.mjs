// Stands in for the other @tauri-apps packages and SvelteKit's $app modules.
export const state = { onRequest: null, waiting: new Map(), backupFails: false, notifications: [] };

export async function invoke(command, args) {
  if (command === "ai_respond") state.waiting.get(args.id)(args.reply);
  if (command === "app_paths") return { data_dir: "", database: "", default_backup_dir: "" };
  if (command === "new_backup_path") {
    if (state.backupFails) throw "Can't write to C:\\Private";
    return "backup.db";
  }
  return null;
}
export async function listen(event, handler) {
  if (event === "ai-request") state.onRequest = handler;
  return () => {};
}
export const emit = async () => {};
export const getCurrentWindow = () => ({ label: "main" });
export const getVersion = async () => "0.0.0";
export const save = async () => null;
export const openUrl = async () => {};
export const isPermissionGranted = async () => true;
export const requestPermission = async () => "granted";
export const sendNotification = (notification) => state.notifications.push(notification);
export const goto = async () => {};
export const page = { url: new URL("http://localhost/") };
