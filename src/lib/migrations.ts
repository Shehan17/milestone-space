/**
 * Database migrations, tracked with PRAGMA user_version.
 *
 * MIGRATIONS[0] brings the database to version 1, MIGRATIONS[1] to version 2, and so on.
 * Each one runs once. Never edit a migration that has already run — add a new one instead.
 *
 * Each migration is sent as ONE execute() call (see migrationSql), so it runs on a single
 * connection, inside a transaction, with foreign keys switched off. This matters for table
 * rebuilds: with foreign keys on, "DROP TABLE projects" would cascade-delete every
 * milestone and task.
 */
/** Now, as sync columns store it: UTC with milliseconds, "2026-12-27T13:40:35.260Z". */
const SYNC_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * The same uid on every install for the three starting categories (ids 1-3), so two devices don't end up with two of
 * each. Never change them. One nobody has edited also has updated_at NEVER_EDITED, so a new device's untouched copy
 * never beats a real edit.
 */
export const STARTER_CATEGORY_UIDS = {
  1: "00000000000000000000000000000001",
  2: "00000000000000000000000000000002",
  3: "00000000000000000000000000000003",
} as const;
export const NEVER_EDITED = "1970-01-01T00:00:00.000Z";

/**
 * Part of v25, so never edit it. Triggers that keep a table's uid, updated_at and the sync_deleted list right for
 * every write, also for rows deleted or changed by a foreign key. `skipUpdate`: SQL for changes that don't count as
 * an edit. DROP TABLE drops them: a later migration that rebuilds one of these tables must create them again.
 */
function syncTriggersV25(table: string, skipUpdate = "0"): string {
  const deleted = `SELECT 1 FROM sync_deleted WHERE table_name = '${table}' AND uid = NEW.uid`;
  return `
  CREATE TRIGGER ${table}_sync_insert AFTER INSERT ON ${table}
  WHEN NEW.uid IS NULL OR NEW.updated_at IS NULL OR EXISTS (${deleted})
  BEGIN
    UPDATE ${table} SET
      uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))),
      updated_at = CASE WHEN NEW.uid IS NULL OR NEW.updated_at IS NULL OR EXISTS (${deleted}) THEN ${SYNC_NOW} ELSE NEW.updated_at END
    WHERE id = NEW.id;
    DELETE FROM sync_deleted WHERE table_name = '${table}' AND uid = NEW.uid;
  END;
  CREATE TRIGGER ${table}_sync_update AFTER UPDATE ON ${table}
  WHEN NEW.updated_at IS OLD.updated_at AND NOT (${skipUpdate})
  BEGIN
    UPDATE ${table} SET updated_at = ${SYNC_NOW} WHERE id = NEW.id;
  END;
  CREATE TRIGGER ${table}_sync_delete AFTER DELETE ON ${table}
  WHEN OLD.uid IS NOT NULL
  BEGIN
    INSERT OR REPLACE INTO sync_deleted (table_name, uid, deleted_at) VALUES ('${table}', OLD.uid, ${SYNC_NOW});
  END;`;
}

/** Part of v25, so never edit it. Adds and fills uid and updated_at (from `lastEdit`), then the triggers. */
function addSyncV25(table: string, lastEdit = "created_at", skipUpdate?: string): string {
  // notes already has updated_at.
  const addUpdatedAt = lastEdit === "updated_at" ? "" : `ALTER TABLE ${table} ADD COLUMN updated_at TEXT;`;
  return `
  ALTER TABLE ${table} ADD COLUMN uid TEXT;
  ${addUpdatedAt}
  UPDATE ${table} SET
    uid = lower(hex(randomblob(16))),
    updated_at = COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', ${lastEdit}), ${SYNC_NOW});
  ${table === "categories" ? STARTER_CATEGORIES_V25 : ""}
  CREATE UNIQUE INDEX idx_${table}_uid ON ${table}(uid);
  ${syncTriggersV25(table, skipUpdate)}`;
}

/** Part of v25, so never edit it. The starting categories' fixed uids, and NEVER_EDITED for those still as they came. */
const STARTER_CATEGORIES_V25 = `
  UPDATE categories SET uid = CASE id
    WHEN 1 THEN '${STARTER_CATEGORY_UIDS[1]}' WHEN 2 THEN '${STARTER_CATEGORY_UIDS[2]}' ELSE '${STARTER_CATEGORY_UIDS[3]}' END
  WHERE id IN (1, 2, 3) AND builtin = 1;
  UPDATE categories SET updated_at = '${NEVER_EDITED}'
  WHERE (id = 2 AND builtin = 1 AND name = 'Personal' AND icon = 'user' AND for_clients = 0 AND sort_order = 0
      AND description = 'Projects for yourself: side projects, hobbies and things you build for fun')
    OR (id = 3 AND builtin = 1 AND name = 'Study' AND icon = 'graduation-cap' AND for_clients = 0 AND sort_order = 1
      AND description = 'Things you''re learning, from uni assignments and exams to online courses and practice projects')
    OR (id = 1 AND builtin = 1 AND name = 'Freelance' AND icon = 'briefcase' AND for_clients = 1 AND sort_order = 2
      AND description = 'Client work you get paid for');`;

/** Part of v25, so never edit it. A project's folder is only on this computer: changing just that isn't an edit. */
const ONLY_FOLDER_CHANGED_V25 = `OLD.local_path IS NOT NEW.local_path
    AND ${["category_id", "client_id", "name", "description", "status", "deadline", "color", "pinned_at", "created_at"]
      .map((c) => `OLD.${c} IS NEW.${c}`)
      .join(" AND ")}`;

export const MIGRATIONS: string[] = [
  // v1: the original client-tracker schema. Uses IF NOT EXISTS because databases
  // created before migrations existed already have these tables.
  `
  CREATE TABLE IF NOT EXISTS clients (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL DEFAULT '',
    notes      TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS projects (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id   INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_hold', 'completed')),
    deadline    TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS milestones (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    due_date    TEXT,
    is_done     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Deleting a milestone keeps its tasks and just unlinks them (SET NULL).
  CREATE TABLE IF NOT EXISTS tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    milestone_id INTEGER REFERENCES milestones(id) ON DELETE SET NULL,
    title        TEXT NOT NULL,
    priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    due_date     TEXT,
    is_done      INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client_id);
  CREATE INDEX IF NOT EXISTS idx_milestones_project ON milestones(project_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_milestone ON tasks(milestone_id);
  `,

  // v2: MilestoneSpace. Projects get a type and a color, and client_id becomes optional.
  // SQLite can't drop NOT NULL in place, so the table is rebuilt (ids are kept).
  // Existing projects all have a client, so they become type 'client'.
  `
  CREATE TABLE projects_new (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
    type        TEXT NOT NULL DEFAULT 'personal' CHECK (type IN ('client', 'personal', 'study')),
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_hold', 'completed')),
    deadline    TEXT,
    color       TEXT NOT NULL DEFAULT '#8b5cf6',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  INSERT INTO projects_new (id, client_id, type, name, description, status, deadline, color, created_at)
  SELECT id, client_id,
    CASE WHEN client_id IS NULL THEN 'personal' ELSE 'client' END,
    name, description, status, deadline,
    -- Spread the preset colors over existing projects so they're easy to tell apart.
    CASE id % 8
      WHEN 1 THEN '#8b5cf6' WHEN 2 THEN '#3b82f6' WHEN 3 THEN '#10b981' WHEN 4 THEN '#f59e0b'
      WHEN 5 THEN '#f43f5e' WHEN 6 THEN '#06b6d4' WHEN 7 THEN '#f97316' ELSE '#ec4899'
    END,
    created_at
  FROM projects;
  DROP TABLE projects;
  ALTER TABLE projects_new RENAME TO projects;
  CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client_id);
  CREATE INDEX IF NOT EXISTS idx_projects_type ON projects(type);
  `,

  // v3: per-project info — one markdown note, a list of links, and custom label/value details.
  // Only new tables, so existing data is untouched.
  `
  CREATE TABLE IF NOT EXISTS project_notes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
    content    TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS project_links (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    url        TEXT NOT NULL,
    type       TEXT NOT NULL DEFAULT 'other'
      CHECK (type IN ('github', 'figma', 'drive', 'store', 'website', 'docs', 'other')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS project_details (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    label      TEXT NOT NULL,
    value      TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_project_links_project ON project_links(project_id);
  CREATE INDEX IF NOT EXISTS idx_project_details_project ON project_details(project_id);
  `,

  // v4: pinned projects for quick access on the dashboard. pinned_at is NULL when not pinned;
  // pinned projects are listed in the order they were pinned. A new nullable column keeps all rows.
  `
  ALTER TABLE projects ADD COLUMN pinned_at TEXT;
  `,

  // v5: the Today list. planned_for is the "YYYY-MM-DD" day a task was picked for, NULL when
  // not planned. A new nullable column keeps all rows.
  `
  ALTER TABLE tasks ADD COLUMN planned_for TEXT;
  CREATE INDEX IF NOT EXISTS idx_tasks_planned ON tasks(planned_for);
  `,

  // v6: the Inbox. Ideas and tasks captured with the global shortcut, sorted into projects later.
  // Only a new table, so existing data is untouched.
  `
  CREATE TABLE IF NOT EXISTS inbox_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    text       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,

  // v7: a local folder per project, for the "Open folder" / "Open in VS Code" buttons.
  // NULL when not set. A new nullable column keeps all rows.
  `
  ALTER TABLE projects ADD COLUMN local_path TEXT;
  `,

  // v8: Kanban board. status is To do / In progress / Done; is_done stays and is kept in sync
  // (is_done = 1 exactly when status = 'done'), so everything that reads is_done still works.
  // board_order is the position within a board column; NULL = after the ordered ones.
  `
  ALTER TABLE tasks ADD COLUMN status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'done'));
  UPDATE tasks SET status = 'done' WHERE is_done = 1;
  ALTER TABLE tasks ADD COLUMN board_order INTEGER;
  `,

  // v9: project templates (Settings page). outline holds the milestones and tasks to create, as
  // text: "# Milestone" lines and "- Task" lines (see templates.ts). Only a new table.
  `
  CREATE TABLE IF NOT EXISTS project_templates (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    type        TEXT NOT NULL DEFAULT 'personal' CHECK (type IN ('client', 'personal', 'study')),
    color       TEXT NOT NULL DEFAULT '#8b5cf6',
    description TEXT NOT NULL DEFAULT '',
    outline     TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,

  // v10: tasks with no project (small one-off tasks). project_id becomes optional; SQLite can't
  // drop NOT NULL in place, so the table is rebuilt (ids and every column are kept).
  `
  CREATE TABLE tasks_new (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id   INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    milestone_id INTEGER REFERENCES milestones(id) ON DELETE SET NULL,
    title        TEXT NOT NULL,
    priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    due_date     TEXT,
    is_done      INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    planned_for  TEXT,
    status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
    board_order  INTEGER
  );
  INSERT INTO tasks_new (id, project_id, milestone_id, title, priority, due_date, is_done, created_at, planned_for, status, board_order)
  SELECT id, project_id, milestone_id, title, priority, due_date, is_done, created_at, planned_for, status, board_order
  FROM tasks;
  DROP TABLE tasks;
  ALTER TABLE tasks_new RENAME TO tasks;
  CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_milestone ON tasks(milestone_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_planned ON tasks(planned_for);
  `,

  // v11: the stash on a project's Tasks tab. stashed_at is when a task was parked there ("not now"),
  // NULL for every other task. Stashed tasks are left out of every list, count and reminder.
  `
  ALTER TABLE tasks ADD COLUMN stashed_at TEXT;
  `,

  // v12: note cards (Keep-style) on projects and clients. A note belongs to exactly one project or
  // one client. Each project's markdown note and each client's notes text become a first card; the
  // old project_notes table and clients.notes column are left as they were (no longer used).
  `
  CREATE TABLE IF NOT EXISTS notes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
    client_id  INTEGER REFERENCES clients(id) ON DELETE CASCADE,
    title      TEXT NOT NULL DEFAULT '',
    content    TEXT NOT NULL DEFAULT '',
    color      TEXT,
    pinned_at  TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((project_id IS NULL) <> (client_id IS NULL))
  );
  CREATE INDEX IF NOT EXISTS idx_notes_project ON notes(project_id);
  CREATE INDEX IF NOT EXISTS idx_notes_client ON notes(client_id);
  INSERT INTO notes (project_id, content, created_at, updated_at)
  SELECT project_id, content, updated_at, updated_at FROM project_notes
  WHERE trim(content) <> '' AND project_id IN (SELECT id FROM projects);
  INSERT INTO notes (client_id, content, created_at, updated_at)
  SELECT id, notes, created_at, created_at FROM clients WHERE trim(notes) <> '';
  `,

  // v13: person mentioned on a task (an existing client, or a name with an email/phone number).
  // The list is small and only edited with its task, so it is kept as JSON on the task row.
  `ALTER TABLE tasks ADD COLUMN mentions TEXT NOT NULL DEFAULT '[]';`,

  // v14: user-editable project categories. The three old types become the built-in categories with
  // fixed ids; projects and templates now point at a category row instead of a CHECK-constrained
  // TEXT type, so both tables have to be rebuilt (SQLite can't drop a constraint in place).
  `
  CREATE TABLE IF NOT EXISTS categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    key         TEXT,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    builtin     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name ON categories(name COLLATE NOCASE);
  INSERT INTO categories (id, key, name, description, builtin) VALUES
    (1, 'client', 'Client', '', 1),
    (2, 'personal', 'Personal', '', 1),
    (3, 'study', 'Study', '', 1);

  CREATE TABLE projects_new (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL DEFAULT 2 REFERENCES categories(id) ON DELETE SET DEFAULT,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_hold', 'completed')),
    deadline    TEXT,
    color       TEXT NOT NULL DEFAULT '#8b5cf6',
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    pinned_at   TEXT,
    local_path  TEXT
  );
  INSERT INTO projects_new (id, client_id, category_id, name, description, status, deadline, color, created_at, pinned_at, local_path)
  SELECT id, client_id,
    CASE type WHEN 'client' THEN 1 WHEN 'study' THEN 3 ELSE 2 END,
    name, description, status, deadline, color, created_at, pinned_at, local_path
  FROM projects;
  DROP TABLE projects;
  ALTER TABLE projects_new RENAME TO projects;
  CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client_id);
  CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category_id);

  CREATE TABLE project_templates_new (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    category_id INTEGER NOT NULL DEFAULT 2 REFERENCES categories(id) ON DELETE SET DEFAULT,
    color       TEXT NOT NULL DEFAULT '#8b5cf6',
    description TEXT NOT NULL DEFAULT '',
    outline     TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  INSERT INTO project_templates_new (id, name, category_id, color, description, outline, created_at)
  SELECT id, name,
    CASE type WHEN 'client' THEN 1 WHEN 'study' THEN 3 ELSE 2 END,
    color, description, outline, created_at
  FROM project_templates;
  DROP TABLE project_templates;
  ALTER TABLE project_templates_new RENAME TO project_templates;
  `,

  // v15: Contacts. The clients table now holds everyone: clients and the people a task is "with", and gets a
  // phone number. Each person mentioned on a task without being a client becomes a contact (one per name,
  // ignoring case; a contact of that name is reused), and every mention then points at its contact.
  `
  ALTER TABLE clients ADD COLUMN phone TEXT NOT NULL DEFAULT '';

  WITH mention AS (
    SELECT t.id AS task_id,
      trim(coalesce(json_extract(CASE WHEN m.type = 'object' THEN m.value END, '$.name'), '')) AS name,
      trim(coalesce(json_extract(CASE WHEN m.type = 'object' THEN m.value END, '$.contact'), '')) AS contact
    FROM tasks t, json_each(CASE WHEN json_valid(t.mentions) THEN t.mentions ELSE '[]' END) m
    WHERE m.type = 'object' AND json_extract(CASE WHEN m.type = 'object' THEN m.value END, '$.client_id') IS NULL
  ),
  person AS (
    SELECT name, contact, MIN(task_id) AS first_task FROM mention WHERE name <> '' GROUP BY lower(name)
  )
  INSERT INTO clients (name, email, phone)
  SELECT name,
    CASE WHEN instr(contact, '@') > 0 THEN contact ELSE '' END,
    CASE WHEN instr(contact, '@') > 0 THEN '' ELSE contact END
  FROM person
  WHERE NOT EXISTS (SELECT 1 FROM clients c WHERE c.name = person.name COLLATE NOCASE)
  ORDER BY first_task;

  UPDATE tasks SET mentions = (
    SELECT json_group_array(
      CASE WHEN json_extract(m.value, '$.client_id') IS NULL
        THEN json_set(m.value, '$.client_id', (
          SELECT c.id FROM clients c
          WHERE c.name = trim(coalesce(json_extract(m.value, '$.name'), '')) COLLATE NOCASE
          ORDER BY c.id LIMIT 1))
        ELSE json(m.value) END)
    FROM json_each(tasks.mentions) m
    WHERE m.type = 'object')
  WHERE json_valid(mentions) AND mentions <> '[]';
  `,

  // v16: Network roles. Each person is a client (projects can be for them), team (people you work with or hand
  // tasks to) or other, chosen by the user. Rows made on the old Clients page are clients: they have projects or
  // notes, or no task mentions them. The ones v15 made from task mentions are team.
  `
  ALTER TABLE clients ADD COLUMN role TEXT NOT NULL DEFAULT 'team' CHECK (role IN ('client', 'team', 'other'));
  UPDATE clients SET role = 'client'
  WHERE id IN (SELECT client_id FROM projects WHERE client_id IS NOT NULL)
     OR id IN (SELECT client_id FROM notes WHERE client_id IS NOT NULL)
     OR id NOT IN (
       SELECT json_extract(m.value, '$.client_id')
       FROM tasks t, json_each(CASE WHEN json_valid(t.mentions) THEN t.mentions ELSE '[]' END) m
       WHERE m.type = 'object' AND json_extract(m.value, '$.client_id') IS NOT NULL);
  `,

  // v17: categories are all equal. "Projects here are for a client" is a switch on any category (for_clients;
  // the old Client one starts with it on), each has an icon the user picks, and the user sets their order
  // (sort_order; today's order to begin with: the old built-ins, then by name). key and builtin are no longer used.
  `
  ALTER TABLE categories ADD COLUMN for_clients INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT 'folder';
  ALTER TABLE categories ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
  UPDATE categories SET for_clients = 1 WHERE key = 'client';
  UPDATE categories SET icon = CASE key WHEN 'client' THEN 'briefcase' WHEN 'personal' THEN 'user'
    WHEN 'study' THEN 'graduation-cap' ELSE 'folder' END;
  UPDATE categories SET sort_order = (
    SELECT COUNT(*) FROM categories c2
    WHERE c2.builtin > categories.builtin
       OR (c2.builtin = categories.builtin AND c2.name COLLATE NOCASE < categories.name COLLATE NOCASE));
  `,

  // v18: the starting categories are Personal, Study, Freelance. Projects point at ids, so renaming Client (id 1,
  // still for clients) to Freelance only changes the label. It's skipped when the user renamed or deleted it, or
  // already has a Freelance category (names are unique). The order changes only if it's still v17's first one.
  // The temp table takes that check before the update moves anything.
  `
  UPDATE categories SET name = 'Freelance'
  WHERE id = 1 AND name = 'Client'
    AND NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Freelance' COLLATE NOCASE);

  CREATE TEMP TABLE v18_order_untouched AS
  SELECT (SELECT sort_order FROM categories WHERE id = 1) = 0
     AND (SELECT sort_order FROM categories WHERE id = 2) = 1
     AND (SELECT sort_order FROM categories WHERE id = 3) = 2 AS untouched;
  UPDATE categories SET sort_order = CASE id WHEN 2 THEN 0 WHEN 3 THEN 1 ELSE 2 END
  WHERE id IN (1, 2, 3) AND (SELECT untouched FROM v18_order_untouched) = 1;
  DROP TABLE v18_order_untouched;
  `,

  // v19: a short description for the starting categories, only where it's still empty and the name is still the
  // default (a renamed category may mean something else now).
  `
  UPDATE categories SET description = CASE id
      WHEN 2 THEN 'Your own projects, hobbies and things at home'
      WHEN 3 THEN 'Courses, exams and things you are learning'
      WHEN 1 THEN 'Paid work you do for clients'
    END
  WHERE description = ''
    AND ((id = 2 AND name = 'Personal') OR (id = 3 AND name = 'Study') OR (id = 1 AND name = 'Freelance'));
  `,

  // v20: clearer descriptions for the starting categories (Study is any learning, not only school). Only where the
  // description is still v19's text, so one the user wrote stays.
  `
  UPDATE categories SET description = 'Projects for yourself: side projects, hobbies and things you build for fun'
  WHERE id = 2 AND description = 'Your own projects, hobbies and things at home';
  UPDATE categories SET description = 'Things you''re learning, from uni assignments and exams to online courses and practice projects'
  WHERE id = 3 AND description = 'Courses, exams and things you are learning';
  UPDATE categories SET description = 'Client work you get paid for'
  WHERE id = 1 AND description = 'Paid work you do for clients';
  `,

  // v21: a Stash for the Inbox, like the one for tasks: stashed ideas leave the list and the sidebar count.
  `
  ALTER TABLE inbox_items ADD COLUMN stashed_at TEXT;
  `,

  // v22: milestones get a start date next to their due date (optional, like it).
  `
  ALTER TABLE milestones ADD COLUMN start_date TEXT;
  `,

  // v23: when a task was completed. Tasks already done keep NULL: nobody recorded when, so don't guess.
  `
  ALTER TABLE tasks ADD COLUMN completed_at TEXT;
  `,

  // v24: the same for milestones; ones already done keep NULL too.
  `
  ALTER TABLE milestones ADD COLUMN completed_at TEXT;
  `,

  // v25: the groundwork for syncing with another device later. Nothing uses it yet. Every synced row gets a permanent
  // random uid (ids count up on each device, so they'd clash) and updated_at (its last edit, UTC); sync_deleted lists
  // deleted rows, so they don't come back from another device. Triggers do all of it, so db.ts doesn't have to.
  `
  CREATE TABLE sync_deleted (
    table_name TEXT NOT NULL,
    uid        TEXT NOT NULL,
    deleted_at TEXT NOT NULL,
    PRIMARY KEY (table_name, uid)
  );
  ${addSyncV25("categories")}
  ${addSyncV25("clients")}
  ${addSyncV25("projects", "created_at", ONLY_FOLDER_CHANGED_V25)}
  ${addSyncV25("milestones")}
  ${addSyncV25("tasks")}
  ${addSyncV25("inbox_items")}
  ${addSyncV25("notes", "updated_at")}
  ${addSyncV25("project_links")}
  ${addSyncV25("project_details")}
  ${addSyncV25("project_templates")}
  `,
];

/** The full SQL for one migration: one transaction, foreign keys off, bumps user_version. */
export function migrationSql(index: number): string {
  return `PRAGMA foreign_keys = OFF;
BEGIN;
${MIGRATIONS[index]}
PRAGMA user_version = ${index + 1};
COMMIT;
PRAGMA foreign_keys = ON;`;
}
