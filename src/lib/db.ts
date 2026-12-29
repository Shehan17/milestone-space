import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Database from "@tauri-apps/plugin-sql";
import type {
  Category,
  CategoryInput,
  Client,
  ClientInput,
  InboxItem,
  Milestone,
  MilestoneInput,
  Note,
  NoteInput,
  NoteOwner,
  PersonRole,
  Project,
  ProjectDetail,
  ProjectDetailInput,
  ProjectInput,
  ProjectLink,
  ProjectLinkInput,
  ProjectTemplate,
  ProjectTemplateInput,
  Priority,
  Task,
  TaskInput,
  TaskMention,
  TaskStatus,
} from "./types";
import { MIGRATIONS, NEVER_EDITED, STARTER_CATEGORY_UIDS, migrationSql } from "./migrations";
import type { Outline } from "./templates";
// Only for "Milestone reached" when a task write completes one (syncMilestones).
import { toast } from "./toast.svelte";

/**
 * `npm run tauri dev` uses its own database so development never touches real data.
 * Installed builds (`npm run tauri build`) use tracker.db. Never rename tracker.db:
 * the installed app would open a new empty database.
 */
const DB_URL = import.meta.env.DEV ? "sqlite:tracker-dev.db" : "sqlite:tracker.db";

let dbPromise: Promise<Database> | null = null;

/** Sent to every window shortly after any write, from any window. The Today widget follows it. */
export const DB_CHANGED = "db-changed";
let changedTimer: ReturnType<typeof setTimeout> | undefined;

/** One db-changed for a burst of writes (an action often runs several). */
function announceChange() {
  clearTimeout(changedTimer);
  changedTimer = setTimeout(() => emit(DB_CHANGED).catch((e) => console.error("db-changed:", e)), 200);
}

async function open(): Promise<Database> {
  // Foreign keys are enabled on every connection by default (sqlx).
  const db = await Database.load(DB_URL);
  if (getCurrentWindow().label === "main") {
    try {
      await migrate(db);
    } catch (e) {
      // A failed migration leaves its transaction open on one of the pool's connections: closing rolls it back.
      await db.close().catch((closeError) => console.error("Closing the database:", closeError));
      throw e;
    }
  } else await waitForMigrations(db);
  const execute = db.execute.bind(db);
  db.execute = async (...args) => {
    const result = await execute(...args);
    announceChange();
    return result;
  };
  // The other windows reload too, e.g. the widget after a restore (the main window opens the database again).
  announceChange();
  return db;
}

/**
 * The other windows (quick capture, the Today widget) often open the database at the same moment as
 * the main window, at startup. Two windows running the same migration would apply it twice, so only
 * the main window migrates and the others wait until it's done.
 */
async function waitForMigrations(db: Database) {
  const STEP_MS = 250;
  for (let waited = 0; ; waited += STEP_MS) {
    const [{ user_version: version }] = await db.select<{ user_version: number }[]>("PRAGMA user_version");
    if (version >= MIGRATIONS.length) return;
    if (waited >= 60_000) throw new Error("The database is still being updated. Open MilestoneSpace and try again.");
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
}

/** The database couldn't be updated for this version of the app. +layout.svelte shows it instead of the pages. */
export class DatabaseUpgradeError extends Error {
  constructor(
    /** The copy made before the update; null when making it failed, so the update never started. */
    readonly backup: string | null,
    cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "DatabaseUpgradeError";
  }
}

/**
 * Copies the database next to itself before migrations change it (tracker.db.backup-before-v25.db). It gets that name
 * only once complete, and never replaces an earlier copy. Returns its path.
 */
async function backupBeforeUpgrade(db: Database): Promise<string> {
  await db.execute("VACUUM INTO $1", [await invoke<string>("upgrade_backup_temp_path")]);
  return invoke<string>("keep_upgrade_backup", { version: MIGRATIONS.length });
}

/** Runs the migrations this database hasn't had yet (see migrations.ts), after making a copy of it. */
async function migrate(db: Database) {
  const [{ user_version: version }] = await db.select<{ user_version: number }[]>("PRAGMA user_version");
  if (version >= MIGRATIONS.length) return;

  // A new database has nothing to copy.
  const [{ tables }] = await db.select<{ tables: number }[]>(
    "SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
  );
  let backup: string | null = null;
  try {
    if (tables > 0) backup = await backupBeforeUpgrade(db);
    await runMigrations(db, version);
  } catch (e) {
    throw new DatabaseUpgradeError(backup, e);
  }
}

async function runMigrations(db: Database, version: number) {
  if (version < 1) {
    // The first test page created a "tasks" table with only (id, title).
    // CREATE TABLE IF NOT EXISTS would keep that old shape, so drop it.
    const cols = await db.select<{ name: string }[]>("PRAGMA table_info(tasks)");
    if (cols.length > 0 && !cols.some((c) => c.name === "project_id")) {
      await db.execute("DROP TABLE tasks");
    }
  }

  for (let i = version; i < MIGRATIONS.length; i++) {
    await db.execute(migrationSql(i));
  }
}

function getDb(): Promise<Database> {
  dbPromise ??= open().catch((e) => {
    // Allow a retry on the next call, but not of a failed upgrade: every page and timer would try it again.
    if (!(e instanceof DatabaseUpgradeError)) dbPromise = null;
    throw e;
  });
  return dbPromise;
}

/** Opens the database and runs any pending migrations. Called once on app start. */
export const initDb = getDb;

// SQLite has no boolean type, so is_done comes back as 0 / 1.
type Raw<T> = Omit<T, "is_done"> & { is_done: number };

function toBool<T extends { is_done: boolean }>(rows: Raw<T>[]): T[] {
  return rows.map((r) => ({ ...r, is_done: r.is_done === 1 }) as unknown as T);
}

/** Empty date inputs give "" — store those as NULL. */
const dateOrNull = (value: string | null) => (value ? value : null);

function isTaskMention(value: unknown): value is TaskMention {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.name === "string" &&
    typeof m.contact === "string" &&
    (m.client_id === null || typeof m.client_id === "number")
  );
}

/** Old rows and hand-edited databases may have no valid JSON here. Blank names and repeats are left out. */
function parseMentions(value: unknown): TaskMention[] {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const mentions = parsed.filter(isTaskMention).filter((m) => m.name.trim());
    return mentions.filter((m, i) => m.client_id === null || mentions.findIndex((x) => x.client_id === m.client_id) === i);
  } catch {
    return [];
  }
}

function mentionsValue(mentions?: TaskMention[]): string {
  return JSON.stringify(
    (mentions ?? [])
      .map((m) => ({ client_id: m.client_id ?? null, name: m.name.trim(), contact: m.contact.trim() }))
      .filter((m) => m.name)
  );
}

function toTasks(rows: Raw<Task>[]): Task[] {
  return toBool(rows).map((task) => ({
    ...task,
    mentions: parseMentions(task.mentions as unknown as string),
  }));
}

// ---------- Undo for deletes ----------

/** Tables whose rows can be deleted with Undo: nothing else points at them. */
type UndoableTable = "tasks" | "inbox_items" | "project_links" | "project_details" | "project_templates" | "notes";

/** Puts a deleted row back. Returned by the delete functions below, for the Undo button. */
export type Undo = () => Promise<void>;

/**
 * Deletes one row and returns a function that inserts it again exactly as it was: same id,
 * created_at, sort order, Today plan... Nothing about the table changes.
 */
async function deleteWithUndo(table: UndoableTable, id: number): Promise<Undo> {
  const db = await getDb();
  const [row] = await db.select<Record<string, unknown>[]>(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  await db.execute(`DELETE FROM ${table} WHERE id = $1`, [id]);
  return async () => {
    if (!row) return;
    const restored = { ...row };
    // The task's milestone may have been deleted in the meantime: keep the task, unlinked.
    if (table === "tasks" && restored.milestone_id != null) {
      const found = await db.select<unknown[]>("SELECT 1 FROM milestones WHERE id = $1", [restored.milestone_id]);
      if (found.length === 0) restored.milestone_id = null;
    }
    // And a person on it may have been deleted: drop that name.
    if (table === "tasks") {
      const people = new Set((await db.select<{ id: number }[]>("SELECT id FROM clients")).map((c) => c.id));
      const mentions = parseMentions(restored.mentions).filter((m) => m.client_id === null || people.has(m.client_id));
      restored.mentions = JSON.stringify(mentions);
    }
    // Likewise the template's category: it falls back to the first category.
    if (table === "project_templates") {
      const found = await db.select<unknown[]>("SELECT 1 FROM categories WHERE id = $1", [restored.category_id]);
      if (found.length === 0) {
        const [first] = await db.select<{ id: number }[]>("SELECT id FROM categories ORDER BY sort_order, id LIMIT 1");
        if (first) restored.category_id = first.id;
      }
    }
    await insertRow(table, restored);
  };
}

/** A row an AI app changed, see aiActivity.svelte.ts. */
export interface RowRef {
  table: "projects" | "milestones" | "tasks" | "inbox_items" | "notes" | "project_links";
  id: number;
}

/** Each row's updated_at, by "table:id"; null when there is no such row. */
export type RowStamps = Record<string, string | null>;

/** The rows' updated_at: triggers change it on every edit (v25), so the same value means nobody touched the row. */
export async function rowStamps(rows: RowRef[]): Promise<RowStamps> {
  const db = await getDb();
  const stamps: RowStamps = {};
  for (const table of new Set(rows.map((r) => r.table))) {
    const ids = rows.filter((r) => r.table === table).map((r) => r.id);
    for (const id of ids) stamps[`${table}:${id}`] = null;
    const found = await db.select<{ id: number; updated_at: string }[]>(
      `SELECT id, updated_at FROM ${table} WHERE id IN (${ids.map((_, i) => `$${i + 1}`).join(", ")})`,
      ids
    );
    for (const row of found) stamps[`${table}:${row.id}`] = row.updated_at;
  }
  return stamps;
}

/** Inserts a row read with SELECT * back as it was (same id and columns). */
async function insertRow(table: string, row: Record<string, unknown>): Promise<void> {
  const db = await getDb();
  const columns = Object.keys(row);
  const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
  await db.execute(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`,
    columns.map((c) => row[c])
  );
}

// ---------- Network (the clients table: clients, team and others) ----------

/** The ids of the tasks with person c.id, as SQL for a subquery. */
const CONTACT_TASK_IDS = `SELECT t.id FROM tasks t, json_each(CASE WHEN json_valid(t.mentions) THEN t.mentions ELSE '[]' END) m
  WHERE json_extract(m.value, '$.client_id') = c.id`;

const CLIENT_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count,
    (SELECT COUNT(*) FROM tasks WHERE id IN (${CONTACT_TASK_IDS})) AS task_count,
    (SELECT COUNT(*) FROM tasks WHERE id IN (${CONTACT_TASK_IDS}) AND is_done = 0 AND stashed_at IS NULL) AS open_task_count
  FROM clients c`;

/** Everyone in the Network, or only the people with one role (`"client"` for a client project's picker). */
export async function getClients(role?: PersonRole): Promise<Client[]> {
  const db = await getDb();
  return role === undefined
    ? db.select<Client[]>(`${CLIENT_SELECT} ORDER BY c.name COLLATE NOCASE`)
    : db.select<Client[]>(`${CLIENT_SELECT} WHERE c.role = $1 ORDER BY c.name COLLATE NOCASE`, [role]);
}

export async function getClient(id: number): Promise<Client | null> {
  const db = await getDb();
  const rows = await db.select<Client[]>(`${CLIENT_SELECT} WHERE c.id = $1`, [id]);
  return rows[0] ?? null;
}

/** What a task shows under a person's name: the email, else the phone number. */
const contactDetail = (input: Pick<ClientInput, "email" | "phone">) => input.email.trim() || input.phone.trim();

/** Returns the new person's id. Notes are note cards now (see Notes below), not a column. */
export async function addClient(input: ClientInput): Promise<number> {
  const db = await getDb();
  const result = await db.execute("INSERT INTO clients (name, role, email, phone) VALUES ($1, $2, $3, $4)", [
    input.name.trim(),
    input.role,
    input.email.trim(),
    input.phone.trim(),
  ]);
  return result.lastInsertId!;
}

/** Only clients have client projects: someone with projects stays a client (PersonForm says so first). */
export async function updateClient(id: number, input: ClientInput): Promise<void> {
  const db = await getDb();
  if (input.role !== "client") {
    const [row] = await db.select<{ n: number }[]>("SELECT COUNT(*) AS n FROM projects WHERE client_id = $1", [id]);
    if (row && row.n > 0) throw new Error("Move their projects to another client before changing their role");
  }
  await db.execute("UPDATE clients SET name = $1, role = $2, email = $3, phone = $4 WHERE id = $5", [
    input.name.trim(),
    input.role,
    input.email.trim(),
    input.phone.trim(),
    id,
  ]);
  // Tasks with the person show the new name and details.
  await rewriteClientMentions(id, "json_set(value, '$.name', $2, '$.contact', $3)", [input.name.trim(), contactDetail(input)]);
}

/** Deletes the person and their client projects (cascade); their tasks elsewhere just lose the name. */
export async function deleteClient(id: number): Promise<void> {
  const db = await getDb();
  await rewriteClientMentions(id, null, []);
  await db.execute("DELETE FROM clients WHERE id = $1", [id]);
}

/**
 * Replaces each mention of person `clientId` ($1) in tasks.mentions with the SQL `replacement` (`value` is the
 * mention's JSON object; `params` are $2, $3...), or removes it when `replacement` is null. Only tasks with the
 * person are written.
 */
async function rewriteClientMentions(clientId: number, replacement: string | null, params: unknown[]): Promise<void> {
  const db = await getDb();
  const kept = replacement === null ? "WHERE json_extract(value, '$.client_id') IS NOT $1" : "";
  const value = replacement === null ? "json(value)" : `CASE WHEN json_extract(value, '$.client_id') = $1 THEN ${replacement} ELSE json(value) END`;
  await db.execute(
    `UPDATE tasks SET mentions = (SELECT json_group_array(${value}) FROM json_each(tasks.mentions) ${kept})
     WHERE id IN (${CONTACT_TASK_IDS.replace("c.id", "$1")})`,
    [clientId, ...params]
  );
}

/**
 * Every mention points at a person in the Network. A name typed in the task form or after @ in quick capture comes
 * with no client_id: it gets the person of that name (ignoring case), or is added as a new Team member. Repeats
 * are dropped.
 */
async function resolveMentions(mentions: TaskMention[] = []): Promise<TaskMention[]> {
  const db = await getDb();
  const resolved: TaskMention[] = [];
  for (const m of mentions) {
    const name = m.name.trim();
    if (!name) continue;
    let mention: TaskMention = { client_id: m.client_id, name, contact: m.contact.trim() };
    if (mention.client_id === null) {
      const [found] = await db.select<Pick<Client, "id" | "name" | "email" | "phone">[]>(
        "SELECT id, name, email, phone FROM clients WHERE name = $1 COLLATE NOCASE ORDER BY id LIMIT 1",
        [name]
      );
      if (found) {
        mention = { client_id: found.id, name: found.name, contact: contactDetail(found) };
      } else {
        const email = mention.contact.includes("@");
        mention.client_id = await addClient({ name, role: "team", email: email ? mention.contact : "", phone: email ? "" : mention.contact });
      }
    }
    if (!resolved.some((r) => r.client_id === mention.client_id)) resolved.push(mention);
  }
  return resolved;
}

// ---------- Categories ----------

type RawCategory = Omit<Category, "for_clients"> & { for_clients: number };

/** All categories in the user's order (Categories page), with how many projects and templates use each. */
export async function getCategories(): Promise<Category[]> {
  const db = await getDb();
  const rows = await db.select<RawCategory[]>(
    `SELECT cat.id, cat.name, cat.description, cat.icon, cat.for_clients, cat.sort_order, cat.created_at,
       (SELECT COUNT(*) FROM projects p WHERE p.category_id = cat.id) AS project_count,
       (SELECT COUNT(*) FROM projects p WHERE p.category_id = cat.id AND p.client_id IS NOT NULL) AS client_project_count,
       (SELECT COUNT(*) FROM project_templates t WHERE t.category_id = cat.id) AS template_count
     FROM categories cat
     ORDER BY cat.sort_order, cat.name COLLATE NOCASE`
  );
  return rows.map((row) => ({ ...row, for_clients: row.for_clients === 1 }));
}

/** Returns the new category's id; it goes last. Names are unique regardless of case (enforced by the index too). */
export async function addCategory(input: CategoryInput): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    `INSERT INTO categories (name, description, icon, for_clients, sort_order)
     VALUES ($1, $2, $3, $4, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM categories))`,
    [input.name.trim(), input.description.trim(), input.icon, input.for_clients ? 1 : 0]
  );
  return result.lastInsertId!;
}

/** "For clients" can't be turned off while projects there have a client (CategoryForm says so first). */
export async function updateCategory(id: number, input: CategoryInput): Promise<void> {
  const db = await getDb();
  if (!input.for_clients) {
    const [row] = await db.select<{ n: number }[]>(
      "SELECT COUNT(*) AS n FROM projects WHERE category_id = $1 AND client_id IS NOT NULL",
      [id]
    );
    if (row && row.n > 0) throw new Error("Projects in this category have a client: move them before turning off “For clients”");
  }
  await db.execute("UPDATE categories SET name = $1, description = $2, icon = $3, for_clients = $4 WHERE id = $5", [
    input.name.trim(),
    input.description.trim(),
    input.icon,
    input.for_clients ? 1 : 0,
    id,
  ]);
}

/** Saves the user's order: `orderedIds` is every category, first to last. */
export async function setCategoryOrder(orderedIds: number[]): Promise<void> {
  if (orderedIds.length === 0) return;
  const db = await getDb();
  const n = orderedIds.length;
  const cases = orderedIds.map((_, i) => `WHEN $${2 * i + 1} THEN $${2 * i + 2}`).join(" ");
  const inList = orderedIds.map((_, i) => `$${2 * n + i + 1}`).join(", ");
  await db.execute(`UPDATE categories SET sort_order = CASE id ${cases} END WHERE id IN (${inList})`, [
    ...orderedIds.flatMap((categoryId, i) => [categoryId, i]),
    ...orderedIds,
  ]);
}

/**
 * Deletes a category after moving its projects and templates to `moveTo` (projects lose their client when
 * `moveTo` isn't for clients). The last category can't be deleted. The returned Undo puts the category back with
 * its id and order, and moves back the projects (with their client) and templates that are still in `moveTo`.
 */
export async function deleteCategory(id: number, moveTo: number): Promise<Undo> {
  const db = await getDb();
  if (moveTo === id) throw new Error("Pick another category for its projects");
  const [category] = await db.select<Record<string, unknown>[]>("SELECT * FROM categories WHERE id = $1", [id]);
  if (!category) throw new Error("That category no longer exists");
  const [target] = await db.select<{ for_clients: number }[]>("SELECT for_clients FROM categories WHERE id = $1", [moveTo]);
  if (!target) throw new Error("The category to move its projects to no longer exists");
  const projects = await db.select<{ id: number; client_id: number | null }[]>(
    "SELECT id, client_id FROM projects WHERE category_id = $1",
    [id]
  );
  const templates = await db.select<{ id: number }[]>("SELECT id FROM project_templates WHERE category_id = $1", [id]);
  await db.execute(
    `UPDATE projects SET category_id = $1, client_id = CASE WHEN $2 = 1 THEN client_id END WHERE category_id = $3`,
    [moveTo, target.for_clients, id]
  );
  await db.execute("UPDATE project_templates SET category_id = $1 WHERE category_id = $2", [moveTo, id]);
  await db.execute("DELETE FROM categories WHERE id = $1", [id]);
  return async () => {
    const taken = await db.select<unknown[]>("SELECT 1 FROM categories WHERE name = $1 COLLATE NOCASE", [category.name]);
    if (taken.length > 0) throw new Error(`Can't undo: there is a category named “${category.name}” again`);
    await insertRow("categories", category);
    // Only those still where they were moved: one moved again since then stays there.
    for (const p of projects) {
      await db.execute("UPDATE projects SET category_id = $1, client_id = $2 WHERE id = $3 AND category_id = $4", [
        id,
        p.client_id,
        p.id,
        moveTo,
      ]);
    }
    if (templates.length > 0) {
      await db.execute(
        `UPDATE project_templates SET category_id = $1 WHERE category_id = $2 AND id IN (${templates.map((t) => Number(t.id)).join(", ")})`,
        [id, moveTo]
      );
    }
  };
}

// ---------- Projects ----------

const PROJECT_SELECT = `
  SELECT p.*, c.name AS client_name, cat.name AS category_name, cat.icon AS category_icon,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.stashed_at IS NULL) AS task_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.stashed_at IS NULL AND t.is_done = 0) AS open_task_count
  FROM projects p
  LEFT JOIN clients c ON c.id = p.client_id
  LEFT JOIN categories cat ON cat.id = p.category_id`;

export async function getProjects(): Promise<Project[]> {
  const db = await getDb();
  return db.select<Project[]>(
    `${PROJECT_SELECT} ORDER BY p.deadline IS NULL, p.deadline, p.name COLLATE NOCASE`
  );
}

export async function getProject(id: number): Promise<Project | null> {
  const db = await getDb();
  const rows = await db.select<Project[]>(`${PROJECT_SELECT} WHERE p.id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Only client projects have a client: the ones in a category that's for clients. As SQL for client_id, with
 * $1 = category_id and $2 = client_id.
 */
const CLIENT_ID_SQL = "CASE WHEN (SELECT for_clients FROM categories WHERE id = $1) = 1 THEN $2 END";

/** Values in column order: category_id, client_id, name, description, status, deadline, color, local_path. */
function projectValues(input: ProjectInput) {
  return [
    input.category_id,
    input.client_id, // kept only in a category for clients, see CLIENT_ID_SQL
    input.name.trim(),
    input.description.trim(),
    input.status,
    dateOrNull(input.deadline),
    input.color,
    input.local_path?.trim() || null,
  ];
}

/** Returns the new project's id. */
export async function addProject(input: ProjectInput): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    `INSERT INTO projects (category_id, client_id, name, description, status, deadline, color, local_path)
     VALUES ($1, ${CLIENT_ID_SQL}, $3, $4, $5, $6, $7, $8)`,
    projectValues(input)
  );
  return result.lastInsertId!;
}

export async function updateProject(id: number, input: ProjectInput): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE projects SET category_id = $1, client_id = ${CLIENT_ID_SQL}, name = $3, description = $4, status = $5,
       deadline = $6, color = $7, local_path = $8
     WHERE id = $9`,
    [...projectValues(input), id]
  );
}

/** Whether anything is in the project: tasks (stashed too), milestones, notes, links or details. */
export async function projectHasContent(id: number): Promise<boolean> {
  const db = await getDb();
  const [{ found }] = await db.select<{ found: number }[]>(
    `SELECT EXISTS (SELECT 1 FROM tasks WHERE project_id = $1) OR EXISTS (SELECT 1 FROM milestones WHERE project_id = $1)
       OR EXISTS (SELECT 1 FROM notes WHERE project_id = $1) OR EXISTS (SELECT 1 FROM project_links WHERE project_id = $1)
       OR EXISTS (SELECT 1 FROM project_details WHERE project_id = $1) AS found`,
    [id]
  );
  return found === 1;
}

/** The ids of a milestone's tasks (stashed ones too). */
export async function milestoneTaskIds(id: number): Promise<number[]> {
  const db = await getDb();
  return (await db.select<{ id: number }[]>("SELECT id FROM tasks WHERE milestone_id = $1", [id])).map((t) => t.id);
}

/** Pins a project to the Today page (pinned_at = now) or unpins it (NULL). */
export async function setProjectPinned(id: number, pinned: boolean): Promise<void> {
  const db = await getDb();
  await db.execute(
    pinned
      ? "UPDATE projects SET pinned_at = datetime('now') WHERE id = $1"
      : "UPDATE projects SET pinned_at = NULL WHERE id = $1",
    [id]
  );
}

export async function deleteProject(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM projects WHERE id = $1", [id]);
}

/** What deleting a project takes with it, in the order to put it back (tasks point at milestones). */
const PROJECT_CONTENT = ["milestones", "tasks", "notes", "project_notes", "project_links", "project_details"] as const;

/** A project's rows as they are in the database. */
export type ProjectCopy = Record<"projects" | (typeof PROJECT_CONTENT)[number], Record<string, unknown>[]>;

/** A full copy of a project, for restoreProject() (an AI app deleting it, ai.ts). */
export async function copyProject(id: number): Promise<ProjectCopy> {
  const db = await getDb();
  const copy = { projects: await db.select("SELECT * FROM projects WHERE id = $1", [id]) } as ProjectCopy;
  for (const table of PROJECT_CONTENT) copy[table] = await db.select(`SELECT * FROM ${table} WHERE project_id = $1`, [id]);
  return copy;
}

/** Puts a deleted project back as it was, all of it or nothing. */
export async function restoreProject(copy: ProjectCopy): Promise<void> {
  const db = await getDb();
  const project = { ...copy.projects[0] };
  const people = new Set((await db.select<{ id: number }[]>("SELECT id FROM clients")).map((c) => c.id));
  // Its client, category or a person on a task may have been deleted in the meantime.
  if (project.client_id !== null && !people.has(project.client_id as number)) project.client_id = null;
  const categories = await getCategories();
  if (!categories.some((c) => c.id === project.category_id)) {
    project.category_id = categories[0].id;
    project.client_id = null;
  }
  await insertRow("projects", project);
  try {
    for (const table of PROJECT_CONTENT) {
      for (const row of copy[table]) {
        const mentions = table === "tasks" && {
          mentions: JSON.stringify(parseMentions(row.mentions).filter((m) => m.client_id === null || people.has(m.client_id))),
        };
        await insertRow(table, { ...row, ...mentions });
      }
    }
  } catch (e) {
    await deleteProject(project.id as number);
    throw e;
  }
}

/**
 * completed_at for an UPDATE of tasks or milestones, where `done` is the SQL for the new is_done: now when the row
 * becomes done, unchanged if it already was (NULL too: done before v23 / v24), NULL when it's open. In an UPDATE's
 * SET, is_done is still the old value.
 */
const completedAtSql = (done: string) =>
  `CASE WHEN ${done} = 0 THEN NULL WHEN is_done = 1 THEN completed_at ELSE datetime('now') END`;

// ---------- Milestones ----------

const MILESTONE_SELECT = `
  SELECT m.*, p.name AS project_name, p.color AS project_color
  FROM milestones m
  JOIN projects p ON p.id = m.project_id`;

/** All milestones, or only one project's when projectId is given. */
export async function getMilestones(projectId?: number): Promise<Milestone[]> {
  const db = await getDb();
  const where = projectId === undefined ? "" : "WHERE m.project_id = $1";
  const rows = await db.select<Raw<Milestone>[]>(
    `${MILESTONE_SELECT} ${where} ORDER BY m.due_date IS NULL, m.due_date, m.id`,
    projectId === undefined ? [] : [projectId]
  );
  return toBool(rows);
}

/** Returns the new milestone's id. */
export async function addMilestone(input: MilestoneInput): Promise<number> {
  const db = await getDb();
  const result = await db.execute(
    "INSERT INTO milestones (project_id, title, description, start_date, due_date) VALUES ($1, $2, $3, $4, $5)",
    [input.project_id, input.title.trim(), input.description.trim(), dateOrNull(input.start_date), dateOrNull(input.due_date)]
  );
  return result.lastInsertId!;
}

export async function updateMilestone(id: number, input: MilestoneInput): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE milestones SET project_id = $1, title = $2, description = $3, start_date = $4, due_date = $5 WHERE id = $6",
    [input.project_id, input.title.trim(), input.description.trim(), dateOrNull(input.start_date), dateOrNull(input.due_date), id]
  );
}

/**
 * Ticks a milestone done, with its open tasks (it follows them, see syncMilestones), or open again (its
 * tasks stay as they are). Returns an Undo that puts the milestone and those tasks back.
 */
export async function setMilestoneDone(id: number, done: boolean): Promise<Undo> {
  const db = await getDb();
  const restoreDates = await rememberMilestoneDates([id]);
  const closed = done
    ? await db.select<{ id: number; status: TaskStatus }[]>(
        "SELECT id, status FROM tasks WHERE milestone_id = $1 AND stashed_at IS NULL AND is_done = 0",
        [id]
      )
    : [];
  await db.execute(`UPDATE milestones SET is_done = $1, completed_at = ${completedAtSql("$1")} WHERE id = $2`, [done ? 1 : 0, id]);
  if (closed.length > 0) {
    await db.execute(
      `UPDATE tasks SET status = 'done', is_done = 1, completed_at = datetime('now')
       WHERE milestone_id = $1 AND stashed_at IS NULL AND is_done = 0`,
      [id]
    );
  }
  return async () => {
    for (const t of closed) {
      await db.execute("UPDATE tasks SET status = $1, is_done = 0, completed_at = NULL WHERE id = $2", [t.status, t.id]);
    }
    await db.execute(`UPDATE milestones SET is_done = $1, completed_at = ${completedAtSql("$1")} WHERE id = $2`, [done ? 0 : 1, id]);
    await restoreDates();
  };
}

/**
 * For an Undo that may make a reopened milestone done again: call it before the change, and the function it returns
 * after undoing it. That makes the milestones that were done so again, with their old completed_at instead of now.
 * One without tasks (ticked by hand) isn't done by itself again, see syncMilestones. One with open tasks stays open.
 */
export async function rememberMilestoneDates(ids: (number | null | undefined)[]): Promise<() => Promise<void>> {
  const unique = [...new Set(ids.filter((id): id is number => id != null))];
  if (unique.length === 0) return async () => {};
  const db = await getDb();
  const placeholders = unique.map((_, i) => `$${i + 1}`).join(", ");
  const before = await db.select<{ id: number; completed_at: string | null }[]>(
    `SELECT id, completed_at FROM milestones WHERE is_done = 1 AND id IN (${placeholders})`,
    unique
  );
  return async () => {
    for (const m of before) {
      await db.execute(
        `UPDATE milestones SET is_done = 1, completed_at = $1 WHERE id = $2 AND (is_done = 1 OR NOT EXISTS
           (SELECT 1 FROM tasks WHERE milestone_id = $2 AND stashed_at IS NULL AND is_done = 0))`,
        [m.completed_at, m.id]
      );
    }
  };
}

/**
 * Milestones follow their tasks: done once all of them are done, open again as soon as one isn't
 * (In progress counts as open). Stashed tasks don't count, and a milestone with no tasks is left as it
 * is (ticked by hand). Called after every task write below, with the milestones it touched.
 */
async function syncMilestones(ids: (number | null | undefined)[]): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is number => id != null))];
  if (unique.length === 0) return;
  const db = await getDb();
  const placeholders = unique.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await db.select<{ id: number; title: string; is_done: number; total: number; done: number }[]>(
    `SELECT m.id, m.title, m.is_done, COUNT(t.id) AS total, COALESCE(SUM(t.is_done), 0) AS done
     FROM milestones m LEFT JOIN tasks t ON t.milestone_id = m.id AND t.stashed_at IS NULL
     WHERE m.id IN (${placeholders}) GROUP BY m.id`,
    unique
  );
  for (const m of rows) {
    if (m.total === 0) continue;
    const allDone = m.done === m.total;
    if (allDone === !!m.is_done) continue;
    await db.execute(`UPDATE milestones SET is_done = $1, completed_at = ${completedAtSql("$1")} WHERE id = $2`, [allDone ? 1 : 0, m.id]);
    if (allDone) toast.success(`Milestone reached: ${m.title}`);
  }
}

/** The milestone a task belongs to (null: none, or no such task). */
async function taskMilestoneId(id: number): Promise<number | null> {
  const db = await getDb();
  const [row] = await db.select<{ milestone_id: number | null }[]>("SELECT milestone_id FROM tasks WHERE id = $1", [id]);
  return row?.milestone_id ?? null;
}

export async function deleteMilestone(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM milestones WHERE id = $1", [id]);
}

/** deleteMilestone with an Undo (AI apps, ai.ts): it comes back with the tasks that are still on no other milestone. */
export async function deleteMilestoneWithUndo(id: number): Promise<Undo> {
  const db = await getDb();
  const [row] = await db.select<Record<string, unknown>[]>("SELECT * FROM milestones WHERE id = $1", [id]);
  const taskIds = await milestoneTaskIds(id);
  await deleteMilestone(id);
  return async () => {
    if (!row) return;
    await insertRow("milestones", row);
    for (const taskId of taskIds) {
      await db.execute("UPDATE tasks SET milestone_id = $1 WHERE id = $2 AND milestone_id IS NULL AND project_id = $3", [
        id,
        taskId,
        row.project_id,
      ]);
    }
    await syncMilestones([id]);
  };
}

// ---------- Tasks ----------

const TASK_SELECT = `
  SELECT t.*, p.name AS project_name, p.color AS project_color, m.title AS milestone_title
  FROM tasks t
  LEFT JOIN projects p ON p.id = t.project_id
  LEFT JOIN milestones m ON m.id = t.milestone_id`;

/**
 * All tasks, or only one project's when projectId is given. Open first, then by due date.
 * Stashed tasks are left out (see getStashedTasks).
 */
export async function getTasks(projectId?: number): Promise<Task[]> {
  const db = await getDb();
  const where = projectId === undefined ? "WHERE t.stashed_at IS NULL" : "WHERE t.stashed_at IS NULL AND t.project_id = $1";
  const rows = await db.select<Raw<Task>[]>(
    `${TASK_SELECT} ${where}
     ORDER BY t.is_done, t.due_date IS NULL, t.due_date,
       CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, t.id`,
    projectId === undefined ? [] : [projectId]
  );
  return toTasks(rows);
}

/**
 * Values in column order: project_id, milestone_id, title, priority, due_date, status, is_done, mentions.
 * A Misc task (no project) keeps only its title, priority, due date, mentions and done state.
 */
function taskValues(input: TaskInput) {
  const misc = input.project_id === null;
  const status = misc && input.status === "in_progress" ? "todo" : input.status;
  return [
    input.project_id,
    misc ? null : input.milestone_id,
    input.title.trim(),
    input.priority,
    dateOrNull(input.due_date),
    status,
    status === "done" ? 1 : 0, // is_done always follows status
    mentionsValue(input.mentions),
  ];
}

/** Adds a task, optionally already planned for a day (the Today page's "New task"). Returns its id. */
export async function addTask(input: TaskInput, plannedFor: string | null = null): Promise<number> {
  const db = await getDb();
  const values = taskValues({ ...input, mentions: await resolveMentions(input.mentions) });
  const result = await db.execute(
    `INSERT INTO tasks (project_id, milestone_id, title, priority, due_date, status, is_done, mentions, planned_for, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $7 = 1 THEN datetime('now') END)`,
    [...values, plannedFor]
  );
  await syncMilestones([values[1] as number | null]);
  return result.lastInsertId!;
}

export async function updateTask(id: number, input: TaskInput): Promise<void> {
  const db = await getDb();
  const before = await taskMilestoneId(id);
  const values = taskValues({ ...input, mentions: await resolveMentions(input.mentions) });
  await db.execute(
    `UPDATE tasks SET project_id = $1, milestone_id = $2, title = $3, priority = $4, due_date = $5,
       status = $6, is_done = $7, mentions = $8, completed_at = ${completedAtSql("$7")}
     WHERE id = $9`,
    [...values, id]
  );
  await syncMilestones([before, values[1] as number | null]);
}

/**
 * updateTask plus the day it's planned for, with an Undo that puts everything back, the completed_at of the task and
 * its milestones too (AI edits, ai.ts).
 */
export async function editTask(before: Task, input: TaskInput, plannedFor: string | null): Promise<Undo> {
  const db = await getDb();
  const restoreDates = await rememberMilestoneDates([before.milestone_id, input.milestone_id]);
  await updateTask(before.id, input);
  if (plannedFor !== before.planned_for) await setTasksPlanned([before.id], plannedFor);
  return async () => {
    await updateTask(before.id, before);
    await db.execute("UPDATE tasks SET planned_for = $1, completed_at = $2 WHERE id = $3", [
      before.planned_for,
      before.completed_at,
      before.id,
    ]);
    await restoreDates();
  };
}

/** The checkbox: done, or back to To do. Undo puts back the status, and the completed_at of the task and its milestone. */
export async function setTaskDone(id: number, done: boolean): Promise<Undo> {
  const db = await getDb();
  const [before] = await db.select<{ status: TaskStatus; completed_at: string | null }[]>(
    "SELECT status, completed_at FROM tasks WHERE id = $1",
    [id]
  );
  const restoreDates = await rememberMilestoneDates([await taskMilestoneId(id)]);
  await setTaskStatus(id, done ? "done" : "todo");
  return async () => {
    if (!before) return;
    await setTaskStatus(id, before.status);
    await db.execute("UPDATE tasks SET completed_at = $1 WHERE id = $2", [before.completed_at, id]);
    await restoreDates();
  };
}

/**
 * Sets the status (and is_done and completed_at with it), e.g. to undo completing an In progress task. To undo
 * reopening one use setTaskDone's Undo: here it would count as completed now.
 */
export async function setTaskStatus(id: number, status: TaskStatus): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE tasks SET is_done = $1, status = $2, completed_at = ${completedAtSql("$1")} WHERE id = $3`,
    [status === "done" ? 1 : 0, status, id]
  );
  await syncMilestones([await taskMilestoneId(id)]);
}

/**
 * Drops a task into a board column. orderedIds is that column's tasks, top to bottom, with the
 * moved task in its new place; their board_order is renumbered to match.
 */
export async function moveTaskOnBoard(id: number, status: TaskStatus, orderedIds: number[]): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE tasks SET status = $1, is_done = $2, completed_at = ${completedAtSql("$2")} WHERE id = $3`,
    [status, status === "done" ? 1 : 0, id]
  );
  await syncMilestones([await taskMilestoneId(id)]);
  if (orderedIds.length === 0) return;
  const n = orderedIds.length;
  const cases = orderedIds.map((_, i) => `WHEN $${2 * i + 1} THEN $${2 * i + 2}`).join(" ");
  const inList = orderedIds.map((_, i) => `$${2 * n + i + 1}`).join(", ");
  await db.execute(`UPDATE tasks SET board_order = CASE id ${cases} END WHERE id IN (${inList})`, [
    ...orderedIds.flatMap((taskId, i) => [taskId, i]),
    ...orderedIds,
  ]);
}

/** Plans tasks for a day ("YYYY-MM-DD"), or takes them off any day's list (null). */
export async function setTasksPlanned(ids: number[], day: string | null): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const placeholders = ids.map((_, i) => `$${i + 2}`).join(", ");
  await db.execute(`UPDATE tasks SET planned_for = $1 WHERE id IN (${placeholders})`, [day, ...ids]);
}

/** Moves tasks onto a milestone (null: off any). Undo puts each back on the milestone it had. */
export async function setTasksMilestone(ids: number[], milestoneId: number | null): Promise<Undo> {
  if (ids.length === 0) return async () => {};
  const db = await getDb();
  const inList = ids.map((_, i) => `$${i + 1}`).join(", ");
  const before = await db.select<{ id: number; milestone_id: number | null }[]>(
    `SELECT id, milestone_id FROM tasks WHERE id IN (${inList})`,
    ids
  );
  const touched = [milestoneId, ...before.map((t) => t.milestone_id)];
  const restoreDates = await rememberMilestoneDates(touched);
  const placeholders = ids.map((_, i) => `$${i + 2}`).join(", ");
  await db.execute(`UPDATE tasks SET milestone_id = $1 WHERE id IN (${placeholders})`, [milestoneId, ...ids]);
  await syncMilestones(touched);
  return async () => {
    for (const t of before) {
      await db.execute("UPDATE tasks SET milestone_id = $1 WHERE id = $2", [t.milestone_id, t.id]);
    }
    await syncMilestones(touched);
    await restoreDates();
  };
}

/** Deleting the last open task completes its milestone; Undo opens it again. */
export async function deleteTask(id: number): Promise<Undo> {
  const milestoneId = await taskMilestoneId(id);
  const undo = await deleteWithUndo("tasks", id);
  await syncMilestones([milestoneId]);
  return async () => {
    await undo();
    await syncMilestones([milestoneId]);
  };
}

// ---------- Stash: tasks parked for later, hidden everywhere but their project's (or General tasks') Stash section ----------

/** Stashed tasks: all, one project's, or the Misc ones (null), the most recently stashed first. */
export async function getStashedTasks(projectId?: number | null): Promise<Task[]> {
  const db = await getDb();
  const where =
    projectId === undefined
      ? "WHERE t.stashed_at IS NOT NULL"
      : projectId === null
        ? "WHERE t.stashed_at IS NOT NULL AND t.project_id IS NULL"
        : "WHERE t.stashed_at IS NOT NULL AND t.project_id = $1";
  const rows = await db.select<Raw<Task>[]>(
    `${TASK_SELECT} ${where} ORDER BY t.stashed_at DESC, t.id DESC`,
    projectId == null ? [] : [projectId]
  );
  return toTasks(rows);
}

/** Moves a task to the stash and off any day's plan. Undo brings it back, plan included. */
export async function stashTask(id: number): Promise<Undo> {
  const db = await getDb();
  const [row] = await db.select<{ planned_for: string | null }[]>("SELECT planned_for FROM tasks WHERE id = $1", [id]);
  await db.execute("UPDATE tasks SET stashed_at = datetime('now'), planned_for = NULL WHERE id = $1", [id]);
  const milestoneId = await taskMilestoneId(id);
  await syncMilestones([milestoneId]);
  return async () => {
    await db.execute("UPDATE tasks SET stashed_at = NULL, planned_for = $1 WHERE id = $2", [row?.planned_for ?? null, id]);
    await syncMilestones([milestoneId]);
  };
}

/** Takes a task out of the stash, back into its project's tasks as it was (not planned for a day). */
export async function unstashTask(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE tasks SET stashed_at = NULL WHERE id = $1", [id]);
  await syncMilestones([await taskMilestoneId(id)]);
}

// ---------- Inbox ----------

/** Newest first. Stashed items are left out (see getStashedInboxItems). */
export async function getInboxItems(): Promise<InboxItem[]> {
  const db = await getDb();
  return db.select<InboxItem[]>("SELECT * FROM inbox_items WHERE stashed_at IS NULL ORDER BY created_at DESC, id DESC");
}

/** For the sidebar badge: stashed items don't count. */
export async function countInboxItems(): Promise<number> {
  const db = await getDb();
  const [{ n }] = await db.select<{ n: number }[]>("SELECT COUNT(*) AS n FROM inbox_items WHERE stashed_at IS NULL");
  return n;
}

/** The Inbox's stash, the most recently stashed first. */
export async function getStashedInboxItems(): Promise<InboxItem[]> {
  const db = await getDb();
  return db.select<InboxItem[]>("SELECT * FROM inbox_items WHERE stashed_at IS NOT NULL ORDER BY stashed_at DESC, id DESC");
}

/** Parks an item in the Inbox's stash. Undo takes it out again. */
export async function stashInboxItem(id: number): Promise<Undo> {
  const db = await getDb();
  await db.execute("UPDATE inbox_items SET stashed_at = datetime('now') WHERE id = $1", [id]);
  return () => unstashInboxItem(id);
}

export async function unstashInboxItem(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE inbox_items SET stashed_at = NULL WHERE id = $1", [id]);
}

/** Returns the new item's id. */
export async function addInboxItem(text: string): Promise<number> {
  const db = await getDb();
  const result = await db.execute("INSERT INTO inbox_items (text) VALUES ($1)", [text.trim()]);
  return result.lastInsertId!;
}

export const deleteInboxItem = (id: number) => deleteWithUndo("inbox_items", id);

// ---------- Project info: links, details ----------

type OrderedTable = "project_links" | "project_details";

/** Next sort_order for a new row: after the last one. */
async function nextSortOrder(db: Database, table: OrderedTable, projectId: number): Promise<number> {
  const [{ next }] = await db.select<{ next: number }[]>(
    `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM ${table} WHERE project_id = $1`,
    [projectId]
  );
  return next;
}

/** Moves a row one place up (-1) or down (+1) within its project, renumbering the list. */
async function moveRow(table: OrderedTable, id: number, direction: -1 | 1): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ id: number }[]>(
    `SELECT id FROM ${table}
     WHERE project_id = (SELECT project_id FROM ${table} WHERE id = $1)
     ORDER BY sort_order, id`,
    [id]
  );
  const from = rows.findIndex((r) => r.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= rows.length) return;
  [rows[from], rows[to]] = [rows[to], rows[from]];
  for (let i = 0; i < rows.length; i++) {
    await db.execute(`UPDATE ${table} SET sort_order = $1 WHERE id = $2`, [i, rows[i].id]);
  }
}

export async function getProjectLinks(projectId: number): Promise<ProjectLink[]> {
  const db = await getDb();
  return db.select<ProjectLink[]>(
    "SELECT * FROM project_links WHERE project_id = $1 ORDER BY sort_order, id",
    [projectId]
  );
}

export async function getProjectLink(id: number): Promise<ProjectLink | null> {
  const db = await getDb();
  const [link] = await db.select<ProjectLink[]>("SELECT * FROM project_links WHERE id = $1", [id]);
  return link ?? null;
}

/** Returns the new link's id. */
export async function addProjectLink(input: ProjectLinkInput): Promise<number> {
  const db = await getDb();
  const order = await nextSortOrder(db, "project_links", input.project_id);
  const result = await db.execute(
    "INSERT INTO project_links (project_id, title, url, type, sort_order) VALUES ($1, $2, $3, $4, $5)",
    [input.project_id, input.title.trim(), input.url.trim(), input.type, order]
  );
  return result.lastInsertId!;
}

export async function updateProjectLink(id: number, input: ProjectLinkInput): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE project_links SET title = $1, url = $2, type = $3 WHERE id = $4", [
    input.title.trim(),
    input.url.trim(),
    input.type,
    id,
  ]);
}

export const deleteProjectLink = (id: number) => deleteWithUndo("project_links", id);

export const moveProjectLink = (id: number, direction: -1 | 1) => moveRow("project_links", id, direction);

export async function getProjectDetails(projectId: number): Promise<ProjectDetail[]> {
  const db = await getDb();
  return db.select<ProjectDetail[]>(
    "SELECT * FROM project_details WHERE project_id = $1 ORDER BY sort_order, id",
    [projectId]
  );
}

export async function addProjectDetail(input: ProjectDetailInput): Promise<void> {
  const db = await getDb();
  const order = await nextSortOrder(db, "project_details", input.project_id);
  await db.execute(
    "INSERT INTO project_details (project_id, label, value, sort_order) VALUES ($1, $2, $3, $4)",
    [input.project_id, input.label.trim(), input.value.trim(), order]
  );
}

/** Updates one field, so saving the label never overwrites a value edited at the same time. */
export async function updateProjectDetail(id: number, field: "label" | "value", text: string): Promise<void> {
  const db = await getDb();
  const sql =
    field === "label"
      ? "UPDATE project_details SET label = $1 WHERE id = $2"
      : "UPDATE project_details SET value = $1 WHERE id = $2";
  await db.execute(sql, [text.trim(), id]);
}

export const deleteProjectDetail = (id: number) => deleteWithUndo("project_details", id);

export const moveProjectDetail = (id: number, direction: -1 | 1) => moveRow("project_details", id, direction);

// ---------- Notes: Keep-style cards on a project or a client ----------

/** The owner's column. Only these two fixed names ever go into the SQL. */
const ownerColumn = (owner: NoteOwner) => (owner.type === "project" ? "project_id" : "client_id");

/** One note card on a project; null when there is none (a person's note doesn't count). */
export async function getProjectNote(id: number): Promise<Note | null> {
  const db = await getDb();
  const [note] = await db.select<Note[]>("SELECT * FROM notes WHERE id = $1 AND project_id IS NOT NULL", [id]);
  return note ?? null;
}

/** Pinned first; within each group the order they were arranged in (sort_order). */
export async function getNotes(owner: NoteOwner): Promise<Note[]> {
  const db = await getDb();
  return db.select<Note[]>(
    `SELECT * FROM notes WHERE ${ownerColumn(owner)} = $1 ORDER BY pinned_at IS NULL, sort_order, id`,
    [owner.id]
  );
}

function noteValues(input: NoteInput) {
  return [input.title.trim(), input.content.replace(/\s+$/, ""), input.color];
}

/** Adds a note in front of the others, like Keep. Returns its id. */
export async function addNote(owner: NoteOwner, input: NoteInput): Promise<number> {
  const db = await getDb();
  const column = ownerColumn(owner);
  const [{ first }] = await db.select<{ first: number }[]>(
    `SELECT COALESCE(MIN(sort_order), 1) - 1 AS first FROM notes WHERE ${column} = $1`,
    [owner.id]
  );
  const result = await db.execute(
    `INSERT INTO notes (${column}, title, content, color, sort_order) VALUES ($1, $2, $3, $4, $5)`,
    [owner.id, ...noteValues(input), first]
  );
  return result.lastInsertId!;
}

export async function updateNote(id: number, input: NoteInput): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE notes SET title = $1, content = $2, color = $3 WHERE id = $4", // a trigger sets updated_at (v25)
    [...noteValues(input), id]
  );
}

/** Pins a note to the top of its board (pinned_at = now) or unpins it (NULL). */
export async function setNotePinned(id: number, pinned: boolean): Promise<void> {
  const db = await getDb();
  await db.execute(
    pinned
      ? "UPDATE notes SET pinned_at = datetime('now') WHERE id = $1"
      : "UPDATE notes SET pinned_at = NULL WHERE id = $1",
    [id]
  );
}

/** Saves a dragged order: orderedIds get sort_order 0, 1, 2... */
export async function reorderNotes(orderedIds: number[]): Promise<void> {
  if (orderedIds.length === 0) return;
  const db = await getDb();
  const n = orderedIds.length;
  const cases = orderedIds.map((_, i) => `WHEN $${2 * i + 1} THEN $${2 * i + 2}`).join(" ");
  const inList = orderedIds.map((_, i) => `$${2 * n + i + 1}`).join(", ");
  await db.execute(`UPDATE notes SET sort_order = CASE id ${cases} END WHERE id IN (${inList})`, [
    ...orderedIds.flatMap((noteId, i) => [noteId, i]),
    ...orderedIds,
  ]);
}

export const deleteNote = (id: number) => deleteWithUndo("notes", id);

// ---------- Project templates ----------

export async function getProjectTemplates(): Promise<ProjectTemplate[]> {
  const db = await getDb();
  return db.select<ProjectTemplate[]>(
    `SELECT t.*, cat.name AS category_name FROM project_templates t
     LEFT JOIN categories cat ON cat.id = t.category_id
     ORDER BY t.name COLLATE NOCASE`
  );
}

function templateValues(input: ProjectTemplateInput) {
  return [input.name.trim(), input.category_id, input.color, input.description.trim(), input.outline.trim()];
}

export async function addProjectTemplate(input: ProjectTemplateInput): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT INTO project_templates (name, category_id, color, description, outline) VALUES ($1, $2, $3, $4, $5)",
    templateValues(input)
  );
}

export async function updateProjectTemplate(id: number, input: ProjectTemplateInput): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE project_templates SET name = $1, category_id = $2, color = $3, description = $4, outline = $5 WHERE id = $6",
    [...templateValues(input), id]
  );
}

export const deleteProjectTemplate = (id: number) => deleteWithUndo("project_templates", id);

/** Adds a template's milestones and tasks to a (new) project. */
export async function addOutlineToProject(projectId: number, outline: Outline, priority: Priority): Promise<void> {
  const db = await getDb();
  const addTasks = async (titles: string[], milestoneId: number | null) => {
    for (const title of titles) {
      await addTask({ project_id: projectId, milestone_id: milestoneId, title, priority, due_date: null, status: "todo" });
    }
  };
  await addTasks(outline.tasks, null);
  for (const milestone of outline.milestones) {
    const result = await db.execute("INSERT INTO milestones (project_id, title) VALUES ($1, $2)", [projectId, milestone.title]);
    await addTasks(milestone.tasks, result.lastInsertId!);
  }
}

// ---------- Backup and export ----------

/**
 * Writes a complete copy of the database to a new file. VACUUM INTO gives a consistent snapshot
 * even while the app is running (the database uses a write-ahead log, so copying the file
 * itself could miss recent changes).
 */
export async function backupDatabaseTo(path: string): Promise<void> {
  const db = await getDb();
  await db.execute("VACUUM INTO $1", [path]);
}

/** Closes every connection, so a restore can replace the file. Reload the page afterwards. */
export async function closeDatabase(): Promise<void> {
  const db = await getDb();
  await db.close();
  dbPromise = null;
}

export const EXPORT_TABLES = [
  "categories",
  "clients",
  "projects",
  "milestones",
  "tasks",
  "inbox_items",
  "project_notes",
  "notes",
  "project_links",
  "project_details",
  "project_templates",
] as const;

export interface DataCounts {
  projects: number;
  milestones: number;
  tasks: number;
  people: number;
  notes: number;
  inbox: number;
  templates: number;
}

/** How much there is, for the Delete all data dialog (stashed tasks and ideas included). */
export async function getDataCounts(): Promise<DataCounts> {
  const db = await getDb();
  const [row] = await db.select<DataCounts[]>(
    `SELECT (SELECT COUNT(*) FROM projects) AS projects,
       (SELECT COUNT(*) FROM milestones) AS milestones,
       (SELECT COUNT(*) FROM tasks) AS tasks,
       (SELECT COUNT(*) FROM clients) AS people,
       (SELECT COUNT(*) FROM notes) AS notes,
       (SELECT COUNT(*) FROM inbox_items) AS inbox,
       (SELECT COUNT(*) FROM project_templates) AS templates`
  );
  return row;
}

/**
 * Empties every table (EXPORT_TABLES) and puts back the starting categories, as a new database has them
 * (migrations v14, v17–v20, v25). Nothing stays in sync_deleted either. Settings live in settings.json and aren't touched. One execute() with foreign keys
 * off, like migrationSql(): the pool's connections have them on, and the order of the deletes then wouldn't
 * matter anyway. Back up first (deleteEverything() in backup.svelte.ts).
 */
export async function deleteAllData(): Promise<void> {
  const db = await getDb();
  await db.execute(`PRAGMA foreign_keys = OFF;
BEGIN;
DELETE FROM tasks;
DELETE FROM milestones;
DELETE FROM notes;
DELETE FROM project_notes;
DELETE FROM project_links;
DELETE FROM project_details;
DELETE FROM projects;
DELETE FROM project_templates;
DELETE FROM clients;
DELETE FROM inbox_items;
DELETE FROM categories;
DELETE FROM sync_deleted;
INSERT INTO categories (id, key, name, description, builtin, for_clients, icon, sort_order, uid, updated_at) VALUES
  (2, 'personal', 'Personal', 'Projects for yourself: side projects, hobbies and things you build for fun', 1, 0, 'user', 0, '${STARTER_CATEGORY_UIDS[2]}', '${NEVER_EDITED}'),
  (3, 'study', 'Study', 'Things you''re learning, from uni assignments and exams to online courses and practice projects', 1, 0, 'graduation-cap', 1, '${STARTER_CATEGORY_UIDS[3]}', '${NEVER_EDITED}'),
  (1, 'client', 'Freelance', 'Client work you get paid for', 1, 1, 'briefcase', 2, '${STARTER_CATEGORY_UIDS[1]}', '${NEVER_EDITED}');
DELETE FROM sqlite_sequence WHERE name <> 'categories';
COMMIT;
PRAGMA foreign_keys = ON;`);
}

/** Every row of every table, as stored, for the JSON export. */
export async function getAllData(): Promise<Record<(typeof EXPORT_TABLES)[number], Record<string, unknown>[]>> {
  const db = await getDb();
  const entries = await Promise.all(
    EXPORT_TABLES.map(async (table) => [table, await db.select<Record<string, unknown>[]>(`SELECT * FROM ${table} ORDER BY id`)])
  );
  return Object.fromEntries(entries);
}
