export type ProjectStatus = "active" | "on_hold" | "completed";
export type Priority = "low" | "medium" | "high";
export type TaskStatus = "todo" | "in_progress" | "done";

export const PROJECT_STATUSES: ProjectStatus[] = ["active", "on_hold", "completed"];
export const PRIORITIES: Priority[] = ["high", "medium", "low"];

/**
 * The ids migration v14 gave the three starting categories (1 is "Freelance" since v18; it was "Client"). Only for
 * the default category setting and mapping the old default_project_type setting (settings.svelte.ts): since v17
 * every category is equal and can be deleted.
 */
export const BUILTIN_CATEGORY_IDS = { client: 1, personal: 2, study: 3 } as const;

/** Preset project colors. The project form also allows a custom color. */
export const PROJECT_COLORS = [
  "#8b5cf6", // violet
  "#3b82f6", // blue
  "#06b6d4", // cyan
  "#10b981", // emerald
  "#f59e0b", // amber
  "#f97316", // orange
  "#f43f5e", // rose
  "#ec4899", // pink
];

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
};

export const TASK_STATUSES: TaskStatus[] = ["todo", "in_progress", "done"];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

/**
 * Misc tasks (called "General tasks" in the UI): small everyday jobs with no project (project_id NULL), listed on
 * the General tasks page (/misc). They can have
 * a due date and mentions but no milestone or board status (db.ts enforces it). This is how they show where a project would.
 */
export const MISC_LABEL = "General";
/** The page's name (sidebar, page title, sentences); MISC_LABEL is the short one where a project name would be. */
export const MISC_PAGE = "General tasks";
/** Their dot is neutral (a theme color, so it follows every theme). */
export const MISC_COLOR = "var(--faint)";

/** False for tasks of projects left out of a list (archived, completed); tasks with no project always count. */
export function inShownProject(task: { project_id: number | null }, shownProjectIds: Set<number>): boolean {
  return task.project_id === null || shownProjectIds.has(task.project_id);
}

export const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** Sort order for tasks: higher priority first, then earlier due date (no date last). */
export function byUrgency(a: Task, b: Task): number {
  return (
    PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
    (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
    a.id - b.id
  );
}

/** Today's plan: open tasks first, finished ones at the bottom (the Today page and the widget). */
export function byTodayOrder(a: Task, b: Task): number {
  return Number(a.is_done) - Number(b.is_done) || byUrgency(a, b);
}

// Dates are stored as "YYYY-MM-DD" strings (what <input type="date"> produces).
// created_at is an SQLite datetime string.

/** What a person in your Network is to you (migration v16). Only clients can have client projects. */
export type PersonRole = "client" | "team" | "other";

export const ROLES: PersonRole[] = ["client", "team", "other"];

export const ROLE_LABELS: Record<PersonRole, string> = {
  client: "Client",
  team: "Team",
  other: "Other",
};

/** One line under the role picker. */
export const ROLE_HINTS: Record<PersonRole, string> = {
  client: "Projects can be for them.",
  team: "People you work with or hand tasks to.",
  other: "Anyone else you want to remember on a task.",
};

/**
 * A person in your Network (the clients table: the code keeps the old name): a client, a team member or someone
 * else, chosen by the user. Email and phone are optional.
 */
export interface ClientInput {
  name: string;
  role: PersonRole;
  email: string;
  phone: string;
}

export interface Client extends ClientInput {
  id: number;
  /** Old free-text notes, copied to a note card by migration v12 and no longer shown or edited. */
  notes: string;
  created_at: string;
  project_count: number;
  /** Tasks with this person (stashed ones too), and the open, unstashed ones among them. */
  task_count: number;
  open_task_count: number;
}

/** A blank person for the New form. */
export function emptyClient(role: PersonRole = "team"): ClientInput {
  return { name: "", role, email: "", phone: "" };
}

/** The icons a category can have (Icon.svelte names), in the picker's order. */
export const CATEGORY_ICONS = [
  "briefcase",
  "user",
  "graduation-cap",
  "gamepad",
  "code",
  "heart",
  "house",
  "book",
  "rocket",
  "palette",
  "globe",
  "folder",
] as const;

export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

/** A category's saved icon, or the folder when it's missing or not one of CATEGORY_ICONS. */
export function categoryIcon(icon: string | null | undefined): CategoryIcon {
  return CATEGORY_ICONS.find((i) => i === icon) ?? "folder";
}

/** A project category, editable on the Categories page (migration v17: all equal, ordered, with an icon). */
export interface CategoryInput {
  name: string;
  description: string;
  icon: CategoryIcon;
  /** "Projects here are for a client": the project form asks which client (a Network person with role client). */
  for_clients: boolean;
}

export interface Category extends CategoryInput {
  id: number;
  /** The user's order (Categories page): used for the Projects page pills and every category picker. */
  sort_order: number;
  project_count: number;
  template_count: number;
  /** Projects here that have a client: for_clients can't be turned off while there are any. */
  client_project_count: number;
  created_at: string;
}

/** Keeps a saved category id usable after its category was deleted: else the first category in order. */
export function validCategoryId(id: number, categories: Pick<Category, "id">[]): number {
  if (categories.some((c) => c.id === id)) return id;
  return categories[0]?.id ?? id;
}

/** Client projects are the ones in a category with "Projects here are for a client" on. */
export function isClientCategory(id: number, categories: Pick<Category, "id" | "for_clients">[]): boolean {
  return categories.find((c) => c.id === id)?.for_clients ?? false;
}

export interface ProjectInput {
  category_id: number;
  /** Only used in a category that's for clients; saved as NULL otherwise. */
  client_id: number | null;
  name: string;
  description: string;
  status: ProjectStatus;
  deadline: string | null;
  /** Hex color, e.g. "#8b5cf6". */
  color: string;
  /** The project's folder on this computer (absolute path); null when not set. */
  local_path: string | null;
}

export interface Project extends ProjectInput {
  id: number;
  created_at: string;
  /** When the project was pinned to the Today page; null when not pinned. */
  pinned_at: string | null;
  client_name: string | null;
  /** Joined from the categories table by PROJECT_SELECT. */
  category_name: string | null;
  category_icon: CategoryIcon | null;
  task_count: number;
  open_task_count: number;
}

export interface MilestoneInput {
  project_id: number;
  title: string;
  description: string;
  /** When work on it begins (v22). Optional, and never after due_date (MilestoneForm checks). */
  start_date: string | null;
  due_date: string | null;
}

export interface Milestone extends MilestoneInput {
  id: number;
  is_done: boolean;
  /** When it was completed (SQLite datetime, UTC); null while open, and for milestones done before v24. */
  completed_at: string | null;
  created_at: string;
  project_name: string;
  project_color: string;
}

/**
 * A person on a task (its "People", tasks.mentions JSON). Name and contact (email, else phone) are a copy of the
 * person's, kept in step by updateClient.
 */
export interface TaskMention {
  /** The person's id. null only for a name not saved yet: addTask / updateTask add it to the Network (Team). */
  client_id: number | null;
  name: string;
  contact: string;
}

export interface TaskInput {
  /** null for a task with no project; such a task has no milestone either. */
  project_id: number | null;
  milestone_id: number | null;
  title: string;
  priority: Priority;
  due_date: string | null;
  /** Saving also sets is_done (true exactly when status is "done"). */
  status: TaskStatus;
  /** The task's people. Optional for older callers; db.ts stores it as JSON. */
  mentions?: TaskMention[];
}

export interface Task extends TaskInput {
  mentions: TaskMention[];
  id: number;
  is_done: boolean;
  /** Position within its board column; null = after the ordered ones. */
  board_order: number | null;
  /** The day ("YYYY-MM-DD") the task was picked for the Today list; null when not planned. */
  planned_for: string | null;
  /** When the task was moved to its project's stash (SQLite datetime); null when it isn't stashed. */
  stashed_at: string | null;
  /** When the task was completed (SQLite datetime, UTC); null while open, and for tasks done before v23. */
  completed_at: string | null;
  created_at: string;
  /** null (both) for a task with no project. */
  project_name: string | null;
  project_color: string | null;
  milestone_title: string | null;
}

/** An idea or task captured with the quick capture shortcut, waiting to be sorted. */
export interface InboxItem {
  id: number;
  text: string;
  created_at: string;
  /** When the item was moved to the Inbox's stash (SQLite datetime); null when it isn't stashed. */
  stashed_at: string | null;
}

/** A starting point for new projects: its category, color and description, plus milestones and tasks. */
export interface ProjectTemplateInput {
  name: string;
  category_id: number;
  color: string;
  description: string;
  /** "# Milestone" and "- Task" lines, see templates.ts. */
  outline: string;
}

export interface ProjectTemplate extends ProjectTemplateInput {
  id: number;
  category_name: string | null;
  created_at: string;
}

// ---------- Project info (links, details) ----------

export type LinkType = "github" | "figma" | "drive" | "store" | "website" | "docs" | "other";

export const LINK_TYPES: LinkType[] = ["github", "figma", "drive", "store", "website", "docs", "other"];

export const LINK_TYPE_LABELS: Record<LinkType, string> = {
  github: "GitHub",
  figma: "Figma",
  drive: "Drive",
  store: "Store",
  website: "Website",
  docs: "Docs",
  other: "Other",
};

export interface ProjectLinkInput {
  project_id: number;
  title: string;
  url: string;
  type: LinkType;
}

export interface ProjectLink extends ProjectLinkInput {
  id: number;
  sort_order: number;
  created_at: string;
}

export interface ProjectDetailInput {
  project_id: number;
  label: string;
  value: string;
}

export interface ProjectDetail extends ProjectDetailInput {
  id: number;
  sort_order: number;
  created_at: string;
}

// ---------- Note cards (projects and clients) ----------

/** Whose notes: a project's or a client's. */
export type NoteOwner = { type: "project" | "client"; id: number };

export interface NoteInput {
  title: string;
  /** Markdown. "- [ ] " lines show as checkboxes that can be ticked on the card. */
  content: string;
  /** One of PROJECT_COLORS as a tint, or null for the plain card. */
  color: string | null;
}

export interface Note extends NoteInput {
  id: number;
  project_id: number | null;
  client_id: number | null;
  /** When it was pinned (pinned notes come first), NULL when not pinned. */
  pinned_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}
