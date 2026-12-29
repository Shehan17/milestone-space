/**
 * The switches in Settings › AI access. Rust checks them on every request: ai.rs has the same ids, and mcp.rs says
 * which ones each tool needs (a test there compares the ids).
 */
export type AiPermission =
  | "see_inbox"
  | "see_notes"
  | "see_links"
  | "change_projects"
  | "change_tasks"
  | "change_inbox"
  | "change_notes"
  | "change_links"
  | "delete_projects"
  | "delete_tasks"
  | "delete_inbox"
  | "delete_notes"
  | "delete_links";

export type AiAction = "see" | "change" | "delete";
export const AI_ACTIONS: { id: AiAction; label: string }[] = [
  { id: "see", label: "See" },
  { id: "change", label: "Change" },
  { id: "delete", label: "Delete" },
];

/** A row of the table: one kind of thing. "always": comes with AI access itself. */
export interface AiPermissionRow extends Record<AiAction, AiPermission | "always"> {
  label: string;
  keywords: string;
}

export const AI_PERMISSION_ROWS: AiPermissionRow[] = [
  { label: "Projects and milestones", keywords: "deadline", see: "always", change: "change_projects", delete: "delete_projects" },
  { label: "Tasks", keywords: "today", see: "always", change: "change_tasks", delete: "delete_tasks" },
  { label: "Inbox ideas", keywords: "", see: "see_inbox", change: "change_inbox", delete: "delete_inbox" },
  { label: "Project notes", keywords: "", see: "see_notes", change: "change_notes", delete: "delete_notes" },
  { label: "Project links", keywords: "url github", see: "see_links", change: "change_links", delete: "delete_links" },
];

/** These do nothing unless the AI app can also see the thing: turning one on turns See on too. */
export const NEEDS_SEE: Partial<Record<AiPermission, AiPermission>> = {
  change_notes: "see_notes",
  delete_inbox: "see_inbox",
  delete_notes: "see_notes",
  change_links: "see_links",
  delete_links: "see_links",
};

/** What's on when AI access is turned on for the first time. The same as in settings.rs. */
export const DEFAULT_AI_PERMISSIONS: AiPermission[] = ["see_inbox", "change_tasks", "change_projects", "change_inbox"];
