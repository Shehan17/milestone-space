# MilestoneSpace

Personal desktop workspace for tracking projects (organized by editable categories), their milestones,
tasks, and deadlines. Single user, local SQLite, Windows.

Stack: Tauri 2 + SvelteKit (Svelte 5 runes, TypeScript) + Tailwind CSS v4 + tauri-plugin-sql (SQLite).
SPA mode: `src/routes/+layout.ts` sets `ssr = false`, adapter-static with `fallback: "index.html"`.

## Commands

- `npm run check` — svelte-check (types + Svelte warnings). Must show 0 errors, 0 warnings.
- `npm run build` — frontend production build; catches Tailwind `@apply` / routing problems.
- `cargo check` in `src-tauri/` — Rust side (only needed after Rust/Cargo/tauri.conf changes).
- `npm run test:ai` — runs the AI tools and their Undo through the real `ai.ts` / `db.ts` on a database in memory
  (`scripts/test-ai/`). Pull requests and releases run it, and `cargo test --lib`.
- `npm run seed:dev` — adds sample people (Network)/projects/tasks to `tracker-dev.db` only
  (`-- --reset` empties it first). Dates are relative to today. Data is in `scripts/seed-dev.mjs`.
- **Do not run `npm run tauri dev`** — the user runs the app themselves.
- `npm run tauri build` makes only the NSIS installer (`bundle.targets` is `["nsis"]`), in
  `src-tauri/target/release/bundle/nsis/`. No `.msi`: it installs to Program Files, the setup .exe per user to
  `AppData\Local\MilestoneSpace`, and mixing the two left two copies and a broken startup entry.
- Releases: `.github/workflows/release.yml` builds the installer when a `v*` tag is pushed and attaches it to a
  **draft** release (tags with `-` become prereleases). It fails unless the tag equals the version in
  `tauri.conf.json`, `package.json` and `Cargo.toml` and the commit is on `main`, and builds with the pinned CLI
  (`tauriScript: npm run tauri`). Routine: bump the three versions (and `Cargo.lock`) → merge to main → tag →
  write the notes on the draft → Publish. Users only hear of it once published (the update check and the
  website skip drafts). A beta is version `0.3.0-beta.1`, tag `v0.3.0-beta.1` (`npm version <v>
  --no-git-tag-version` bumps `package.json` and the lock); publish it as a pre-release, never "latest". The
  website's Download button skips prereleases; its download card shows "Try the beta" only while one is newer
  than the latest release.
- The installer uses our own NSIS template, `src-tauri/windows/installer.nsi` (`bundle.windows.nsis.template`):
  Tauri's default for the pinned `@tauri-apps/cli` 2.12.1 (keep it pinned; on an upgrade, diff against the new
  default), with changes listed at its top and marked "MilestoneSpace". A first install has one page (Install,
  Options: folder and desktop shortcut) and a Finish page; an update shows no pages, goes into the old folder and
  reopens the app; older over newer is refused. The uninstaller never deletes the app data folder (no
  "Delete the application data" box). Publisher is `Shehan` (`Software\Shehan\MilestoneSpace`): don't change it.

## Data: do not lose it

- The database is `%APPDATA%\com.shehan.milestonespace\tracker.db`. The folder comes from
  `identifier` in `src-tauri/tauri.conf.json`. **Never change the identifier** (or the
  `sqlite:tracker.db` name in `db.ts`): the app would open a new empty database.
- `tracker.db` holds the user's real day-to-day data (used by the installed build).
  Development (`npm run tauri dev`, `import.meta.env.DEV`) uses `tracker-dev.db` in the same
  folder; the sidebar shows a DEV badge. Test migrations and data scripts against
  `tracker-dev.db` (or a copy of `tracker.db`), never the real file.
- Settings are `settings.json` (`settings-dev.json` for dev) in the same folder, read/written by
  Rust (`src-tauri/src/settings.rs`). `src/lib/settings.svelte.ts` owns the fields and loads them in
  `+layout.ts` before any page renders; Rust only acts on `close_to_tray`, `start_minimized`,
  `quick_capture_keys`, `show_widget`, `widget_on_top`, `ai_enabled`, `ai_permissions`. The quick capture keys and the two widget ones change only through their own
  commands (`save_settings` keeps Rust's values), and Rust emits `settings-changed` when the tray changes them. The color theme alone stays in localStorage (`theme.ts`, applied in `app.html`).
  `resetSettings()` (Settings › General › Reset) puts every setting and the theme back to the defaults, through
  Rust's commands for the widget and quick capture keys, and returns an Undo. It never touches the database, Start
  with Windows or `last_backup_at`.
- Backups (`src/lib/backup.svelte.ts`) use `VACUUM INTO` (the DB is in WAL mode, so copying the file
  can miss changes). Rust (`src-tauri/src/data.rs`) names files, prunes old `milestonespace-backup-*.db`
  files only, and swaps the file on restore after the frontend closes the pool and saves a
  `tracker.db.backup-before-restore-<time>` copy.
  Settings › Data and backup › Delete all data (`deleteEverything()`) makes a normal backup first (nothing is
  deleted if it fails), then `deleteAllData()` empties every `EXPORT_TABLES` table in one `execute()` with foreign
  keys off and puts back the starting categories (Personal 2, Study 3, Freelance 1). Settings stay; the dialog
  needs DELETE typed.
- Before editing the user's data directly, close the app and copy `tracker.db` to a
  `tracker.db.backup-<reason>` file next to it. Node 24's built-in `node:sqlite`
  (`DatabaseSync`) works for reading/writing it; there is no sqlite3 CLI.

## Database code

- All SQL lives in `src/lib/db.ts` (typed get/add/update/delete per table). Types in `src/lib/types.ts`.
- Project categories live in the `categories` table (v14); `projects.category_id` and
  `project_templates.category_id` point at it. New databases start with Personal (id 2, the default), Study (3) and
  Freelance (1, for clients): v18 renamed Client to Freelance and put it last, unless the user had changed them;
  v19 gave the three a short description where theirs was empty and the name still the default; v20 reworded those
  where they were still v19's text (Study: anything you're learning, not only school).
  Since v17 all categories are equal: any can be renamed, reordered (`sort_order`, `setCategoryOrder()`;
  `getCategories()` returns them in that order, which the Projects page pills and every picker use) or deleted,
  except the last one. `deleteCategory(id, moveTo)` first moves its projects and
  templates to `moveTo` (clearing `client_id` when `moveTo` isn't for clients) and returns an Undo that puts back
  the category, its projects' clients and the templates. So the FK's `ON DELETE SET DEFAULT` (2) never fires.
  Each category has an `icon` (one of `CATEGORY_ICONS`, shown by `CategoryIcon`) and `for_clients`: "Projects here
  are for a client". Only those ask for a client (`isClientCategory()`, `CLIENT_ID_SQL`), and `updateCategory`
  won't turn it off while projects there have one. The old `key` / `builtin` columns are no longer read;
  `BUILTIN_CATEGORY_IDS` is only for the default category setting and `loadSettings()` mapping the old
  `default_project_type` string once. A missing category id falls back to the first category (`validCategoryId()`).
  `settings.default_category_id` can also be set with Make default on the Categories page. The CSV export column is
  "Category".
- The **Network** (UI name) is the `clients` table: everyone the user deals with. The SQL and TS names stay
  `clients` / `Client` / `getClients` / `client_id`. Each person has a `role` (v16) the user picks in `PersonForm`:
  `client` (projects can be for them), `team` (people you work with or hand tasks to) or `other` (`ROLE_LABELS`,
  `ROLE_HINTS` in `types.ts`). Only clients appear in a client project's picker (`getClients("client")`), and
  `updateClient` won't move someone with client projects off `client` (the form says so first). Name required;
  `email` and `phone` (v15) optional.
- `tasks.mentions` (v13) is a JSON array of `TaskMention` (`client_id`, `name`, `contact`: the person's email, else
  phone), shown as the task's **People** and parsed leniently by `toTasks()`. Misc tasks have them too. Every
  mention points at a Network person: v15 turned the old ad-hoc ones into rows (one per name, ignoring case; v16
  made those Team), and `resolveMentions()` in `addTask` / `updateTask` turns a mention with `client_id` null (a new
  name from `PeoplePicker` or an `@name`) into the person of that name, or a new Team member. So a cancelled task
  form never leaves a stray person. `updateClient` rewrites name/contact in every task with that person;
  `deleteClient` takes them off those tasks (and still cascades to their client projects).
- Schema changes go in `src/lib/migrations.ts`, tracked with `PRAGMA user_version`. Only the `main` window
  migrates; the other windows (quick capture, the widget) wait in `db.ts` until it's done, so a migration never
  runs twice when they open at the same time.
  `MIGRATIONS[i]` takes the DB to version `i + 1`. **Never edit a migration that has already
  run** — append a new one.
- Each migration runs as ONE `execute()` call via `migrationSql()` (foreign keys OFF, BEGIN,
  SQL, set user_version, COMMIT, foreign keys ON). This is required: the plugin uses a sqlx
  connection pool, so separate calls may hit different connections, and sqlx turns foreign
  keys ON for every connection. With them on, `DROP TABLE projects` cascade-deletes all
  milestones and tasks. sqlx runs multi-statement strings on one connection.
- Before migrating an existing database, `db.ts` saves a copy next to it: `tracker.db.backup-before-v<newest>.db` (-2, -3...
  if taken; `keep_upgrade_backup` in `data.rs`). No copy, no migration. A failure throws `DatabaseUpgradeError`,
  which `+layout.svelte` shows instead of the app (`UpgradeError.svelte`), and closes the pool to roll back.
- Groundwork for optional sync with a phone later (v25; nothing uses it yet, and the app never needs an account): the
  ten synced tables (all of `EXPORT_TABLES` but `project_notes`) have `uid` (random, permanent; the starting categories
  have fixed ones, `STARTER_CATEGORY_UIDS`) and `updated_at` (last edit, UTC with ms), and `sync_deleted` lists deleted
  rows. **Triggers** (`<table>_sync_insert/_update/_delete`) fill them in, so never write them in `db.ts`. Changing only
  a project's `local_path` isn't an edit. `id` is still what links, URLs and queries use. A new table with user data
  needs the same columns and triggers. In a migration, an UPDATE of a synced table counts as an edit unless it sets
  `updated_at` to something else.
- Rebuilding a table (SQLite can't alter NOT NULL etc.): create `x_new`, copy rows keeping ids,
  drop `x`, rename `x_new` to `x`, recreate its indexes
  and, for a synced table, its `uid` index and three triggers (DROP TABLE drops them; copy `uid` and `updated_at` too).
- Before shipping a risky migration, test it against a copy of the real `tracker.db` and
  compare row counts before/after.
- Conventions: dates are `"YYYY-MM-DD"` text (from `<input type="date">`; `""` saved as NULL);
  `created_at` is SQLite `datetime('now')`; `is_done` is 0/1 in SQL, mapped to boolean in
  `db.ts`. Tasks also have `status` (todo / in_progress / done, for the Kanban board); `is_done`
  must always equal `status = 'done'`, so write both together (only via `db.ts`).
  `tasks.completed_at` (v23, UTC datetime) goes with them: set when a task becomes done (`completedAtSql()`), kept
  while it stays done, NULL when open. Tasks done before v23 have NULL: treat it as "unknown", don't backfill it.
  `milestones.completed_at` (v24) works the same. An Undo that can make a reopened milestone done again restores its
  old date with `rememberMilestoneDates()` (which also makes a hand-ticked one without tasks done again).
  `projects.client_id` is only set when the project's category is for clients. `tasks.project_id` is NULL for a **Misc task**
  (to-dos that need no project, like "pay a bill", migration v10). The UI calls them **General tasks**: `MISC_PAGE`
  ("General tasks") on the sidebar, the page title and in sentences, `MISC_LABEL` ("General") where a project name
  would be; the code, the `misc` kind and the `/misc` route keep "Misc" (nothing stored uses the label). A Misc task is just a title, priority, optional
  due date, mentions and done state: `taskValues()` in `db.ts` drops its milestone and turns `in_progress` into
  `todo`, and `TaskForm` hides those fields. A dated Misc task shows in Today's due lists and reminders, and
  the Misc page puts overdue / due-within-3-days ones first. It lives on the Misc page and at the bottom of All tasks, can be
  planned for Today, and shows as `MISC_LABEL` / `MISC_COLOR` (`types.ts`) where a project name would;
  `inShownProject()` keeps it in lists that leave out archived/completed projects. Deleting a client cascades
  to their projects; deleting a milestone sets `tasks.milestone_id` to NULL.
  Milestones follow their tasks: every task write in `db.ts` calls `syncMilestones()`, which marks a milestone done
  when all its (unstashed) tasks are done and open again when one isn't, with a "Milestone reached" toast. A milestone
  with no tasks is ticked by hand; `setMilestoneDone(id, true)` also completes its open tasks and returns an Undo.
  A milestone card's Add tasks dialog (Milestones tab) picks from the project's tasks with no milestone
  (`setTasksMilestone(ids, id)`, with Undo) or makes a new task in it.
  Existing milestones aren't recomputed until one of their tasks changes.
  A milestone has an optional `start_date` (v22) next to `due_date`: `MilestoneForm` won't save a due date before
  it, and the card shows it with `startText()` ("Starts tomorrow", "Started 3 Nov"). Sorting, Coming up and
  reminders still use only `due_date`.
  `tasks.stashed_at` (v11) parks a task in its project's **Stash** (a section under the Tasks tab), or for a Misc
  task the General tasks page's: `getTasks()` and the project counts leave stashed tasks out, so they vanish from
  every list, Today, reminders and the widget; `getStashedTasks(projectId)` lists them (`null`: the Misc ones).
  `stashTask()` also clears `planned_for` (its Undo puts it back). `inbox_items.stashed_at` (v21) does the same for
  the Inbox: `getInboxItems()` and the sidebar count leave stashed ideas out, `getStashedInboxItems()` lists them.
  Every Stash is a `StashSection` (folded card); task rows in it are `StashedTaskRow`.
  `notes` (v12) are Keep-style note cards: each belongs to exactly one project or one Network person (`NoteOwner`), with a
  title, markdown content, an optional color (one of `PROJECT_COLORS`, shown as a tint), `pinned_at` and `sort_order`
  (new notes go first). v12 copied each `project_notes` note and `clients.notes` text into a card; that table and
  column are no longer used (kept as they were).

## Frontend

- Routes: `/` Today (start page: tasks picked for today via `tasks.planned_for`, plus Needs attention,
  stats, pinned projects, Coming up and the Getting started checklist), `/inbox`, `/projects`,
  `/projects/[id]`, `/tasks` (All tasks, grouped by project, General tasks last; the project filter has "General" too), `/misc` (General tasks, `G then G`). Under "More" in the sidebar: `/categories`
  (`G then K`: order, icons, "for clients", Make default; Alt+↑/↓ moves a focused row; a project count links to
  `/projects?category=ID`, the Projects page's category filter, kept in the URL with `?client=`), `/network` (`G then N`; tabs All / Clients / Team / Other in
  `?role=`; a row opens `/network/[id]`: the tasks they're on, their projects if a client, and notes), `/settings`. There is no Dashboard any more (Today replaced it); a saved
  `start_page` that isn't in `START_PAGES` falls back to Today.
  `/quick` is the quick capture window: `+layout.svelte` renders it bare (no sidebar/shortcuts).
  It works like the New dialog: in the text field ←/→ pick what to add (`kindStep()`) and ↑/↓ the task's project
  (`projectStep()`; Misc → each project for Today, projects only for Project task); for a Project task Shift+↑/↓
  picks one of the project's open milestones or none (`milestoneStep()`); scrolling over the field does the same
  (`wheelStepper()`, also used by the widget). Kinds, labels and the cycling
  are shared in `quickadd.svelte.ts`. Quick capture cycles Inbox → Project task → Today → Misc (no New project), then its Open MilestoneSpace
  button (Enter then opens the main window instead of saving);
  the New dialog Today → Project task → Inbox → Misc → New project. For a task quick capture tells the main
  window with `notifyDataChangedEverywhere()`. In both, a task's `@name` puts a person on it: Tab completes it (again:
  the next match), the hint shows who, and on save `extractTags()` (`src/lib/people.ts`) takes the names out
  (removed at the end, kept as a word mid-sentence); a new name joins the Team. `@` only counts at the start
  of a word, so email addresses don't. Inbox ideas keep their text as typed.
  `/widget` is the Today widget (also bare): today's plan in a small window on the desktop. You can check tasks off,
  add a task for today (↑/↓ or the mouse wheel in the field: project) and click a task to open it in the main window (`openInMain()` in `system.ts` →
  `open_main` → `navigate` event, which `+layout.svelte` turns into `goto`). It reloads on `db-changed`: `db.ts` wraps
  `execute` so every write from any window sends it (debounced). The pages in the main window keep listening to
  `data-changed` (`onDataChanged`) only. Today's `/?plan=1` opens the task picker.
- Task rows show a task's people with `TaskPeople` (names linking to `/network/[id]`), and so does the project
  page header (`peopleOnTasks()`, next to the linked client). The task form edits them with `PeoplePicker` (suggests
  Team, then Other, then Clients on focus; Enter adds; a new name joins the Team when the task is saved).
  `RoleBadge` shows a role.
- Reusable components in `src/lib/components/`. Forms (`ProjectForm`, `TaskForm`, ...) take a
  `$bindable` `values` object; the page owns the draft `$state` and opens it in `Modal`
  (which wraps a `<form>` and calls `onsubmit`). Pages load data in `onMount` and reload
  after each change; until the first load they show `Skeleton`, never the empty state.
- Validation: wrap inputs in `Field` with an `error` (string or null, worked out from the values).
  `Modal` won't submit while a field has one, shows the messages after the first Save, and
  focuses the first bad field. Mark the field to focus first with `data-autofocus`. Edit dialogs
  pass `ondelete` for the Delete button in the footer. Date fields use `DateInput` (quick choices).
- The sidebar's New button (and N on pages without their own N) opens `QuickAdd.svelte` (state in `src/lib/quickadd.svelte.ts`): a task
  for today (in a project or Misc), a task for a project, an idea for the Inbox, a Misc task, or a project. It lives in the layout, so after adding it calls
  `notifyDataChanged()`; pages that list tasks or projects reload with `onDataChanged(load)`.
- Feedback: `toast.success("Task added")` etc. (`src/lib/toast.svelte.ts`, shown by `Toaster` in
  `+layout.svelte`) after every action whose result isn't visible on the page.
- Deletes: single rows (task, inbox item, link, detail, template, note) delete at once and offer Undo:
  their `db.ts` delete returns an `undo` function (re-inserts the exact row) for `toast.undo(...)`,
  which Ctrl+Z also runs. Deletes that cascade (project, client, milestone) keep a confirm dialog.
- Notes: `NoteBoard` (project page's "Notes & links" tab, client page) lays cards out as a masonry grid (absolutely
  placed, each in the shortest column), pinned ones first; drag or ←/→ reorders, P pins, Delete deletes with Undo.
  `NoteCard` renders the markdown (`src/lib/markdown.ts`) with clickable `- [ ]` checkboxes, and images as links: a
  note must never load anything from the internet by itself; `NoteEditor` opens a
  note in a `Modal` with no Save button: it saves as you type and on close, and creates a new note only once it has text.
- Empty lists use `EmptyState` with an icon (required), a message, a hint and the button that fixes it (`compact`
  in side columns). Loading uses `Skeleton` shaped like the rows it stands for (`variant` `task`, `person`,
  `compact` for the widget) or `SkeletonCards` (the Projects grid); pages with a header (project, person) show
  its shape too.
- Today's Overdue / This week / Coming up come from `dueItems()` in `src/lib/due.ts`. Every stat tile leads somewhere:
  Overdue and This week switch the Coming up card to exactly the items they count (milestones and project
  deadlines too) and scroll to it, clicking again goes back; Open tasks opens All tasks.
- Friendly deadlines come from `src/lib/dates.ts` via `DeadlineLabel`: overdue red,
  within 3 days orange, otherwise gray; relative within a week, the date after that; nothing when
  there is no date. Parse dates as local, not with `new Date("YYYY-MM-DD")` (UTC).
- Keyboard shortcuts live in `src/lib/shortcuts.svelte.ts`: pages register keys with
  `useShortcuts({ n: openNew })`, task rows handle their own keys in `TaskRow`. Add every new
  shortcut to `shortcutGroups()` (the `?` dialog and Settings list it). Delete on a focused task
  deletes it with Undo.
- The project page's Overview works without dates or milestones: **Up next** is every open task (`TaskRow`), ranked
  overdue → in progress → planned for today → other dated → undated (then date, priority, id), the first 5 plus
  "N more", with a one-line add field at the bottom. While a project has no tasks (none stashed either), a
  "Get this project going" card replaces the tiles and Up next: the add field, then optional milestones, deadline and folder.
- The project page keeps its tab in the URL (`/projects/5?tab=tasks`); link straight to a tab. Settings
  likewise shows one section at a time (`/settings?section=data`, `SECTIONS` in its page, grouped Preferences /
  Work / App in `SettingsNav`; `window` is Window and widget: sidebar, title bar clock, Today widget). Each section
  is its own component in `src/lib/components/settings/` (`GeneralSettings`, `AppearanceSettings`, ...) made of
  `SettingsCard`s (optional `icon`, header `actions`, `tone="danger"`) of `SettingRow`s (`keywords`, `leading`)
  and `SettingBlock`s (non-row content). It reopens on the last section used (`localStorage` `settings-section`; a `?section=` link wins). Search (`/` focuses it): every section is shown stacked and each row or
  block hides itself when the query doesn't match its label, description, keywords or section name
  (`search.svelte.ts`); empty cards and sections hide via `.settings-searching` in app.css. Give every new setting
  a few `keywords`.
- Settings that pages must respect: `sidebar_new_button` hides the sidebar's New button (N still works) and
  `sidebar_capture_tip` its "Capture from anywhere" card (the card's × turns it off); `formatDate`/`formatTime` follow the date/time format, new drafts
  use `emptyProject()` / `emptyTask()` (default category / priority), `isArchived(project)` hides
  completed projects from lists when "Move to Archive" is on, and the Today greeting uses `display_name`.
- The main window runs reminders (`notifications.ts`, once a minute) and automatic backups
  (every 15 min) from `+layout.svelte`; it keeps running while hidden in the tray.
- Tutorial (`src/lib/tutorial.svelte.ts` has the steps, `Tutorial.svelte` in `+layout.svelte` shows them): a spotlight
  tour that opens once, only while there are no projects, tasks, people or inbox items (so never after an update), and
  from Settings › About. Seen or skipped is `localStorage` `milestonespace.tutorialSeen`. A step points at an element with
  `data-tour="name"` (sidebar links use their href); when it isn't shown the card is centered. Keep the steps in line
  with the pages they describe; doing the first steps stays with Today's Getting started list.
- Update check (`src/lib/updates.svelte.ts`): the main window asks the GitHub API for the latest release 20 s after
  start and once a day (not in dev; `settings.check_for_updates`, Settings › About also has Check for updates). A newer one
  shows a toast with Download, which opens the release page; installing stays manual. No updater plugin or keys.
  A full version asks for `/releases/latest` (no prereleases); a beta (version with `-`) lists recent releases and
  takes the newest, betas included. `isNewer()` follows semver, so 0.3.0 beats 0.3.0-beta.2.
- Send feedback (`src/lib/feedback.svelte.ts`, `FeedbackDialog.svelte` in `+layout.svelte`): Problem / Idea / Other,
  a message and an optional reply email, posted to Web3Forms (`FEEDBACK_ACCESS_KEY`), which emails the developer;
  "Report on GitHub instead" opens a prefilled issue. With no key only the GitHub link shows. Opened from Settings ›
  About and the Report button every `toast.error` has (the error goes along). A failed send shows in the dialog,
  not as an error toast.
- AI access (Settings › AI access, off by default: `ai_enabled` plus a switch per permission in `ai_permissions`): AI apps start `MilestoneSpace.exe mcp`
  (`src-tauri/src/mcp.rs`, official `rmcp` SDK, stdio, no window), which passes each tool call to the running app over a
  named pipe only this Windows user can open. `ai.rs` checks the switches on every call and sends `ai-request` to the main window, where
  `src/lib/ai.ts` runs it through `db.ts` (a request older than its 20 s timeout is skipped, so a retry can't double it). The helper never opens the database. Tools:
  `list_projects`, `list_tasks`, `list_categories`, `list_inbox`, `list_notes`, `list_links`, `add_task`, `add_tasks`, `update_task`, `complete_task`,
  `add_inbox_idea`, `inbox_to_task`, `create_milestone`, `update_milestone`, `complete_milestone`, `create_project`,
  `update_project`, `add_note`, `update_note`, `add_link`, `update_link`, `delete_task`, `delete_idea`, `delete_note`,
  `delete_link`, `delete_milestone`, `delete_project`; a new one goes in `TOOLS` + `input_schema` (mcp.rs, with the switches it `needs`), `TOOLS` (ai.ts) and
  `EXPECTED` (the test in ai.rs). The switches (a See / Change / Delete table) are in `aiPermissions.ts` and `PERMISSIONS` (ai.rs): seeing projects,
  milestones and tasks has none; notes, links and deleting are off by default and stay that way. AI apps are offered only
  the allowed tools (all of them while AI access is off or the app isn't running, since many ask once), and calls are
  checked anyway. The helper asks every 5 s which tools are allowed and sends `tools/list_changed` when that changes; not every
  AI app listens. If the pipe can't be made, `keep_listening()` retries and the page shows why (`ai-listener`). Deletes take one item, and the AI must give its exact name; `delete_project` makes a backup first (or
  reuses one from the last hour if nothing in the project changed since) and its Undo puts back a full copy (`copyProject()` / `restoreProject()`).
  Ready-made prompts (`PROMPTS`, mcp.rs) are fixed text. Every change goes through `recordAiChange()`
  (`aiActivity.svelte.ts`): listed in Settings › AI access › Recent AI changes (last 200, kept in `localStorage`; Restore and Delete all data clear it) with Undo until the app closes,
  refused once a touched row's `updated_at` changed (a task's milestone is only `alongside`: it doesn't block); a burst shares one toast with Review.
  Changes the user hasn't looked at (`seen`) are counted in a badge on the sidebar's Settings link until that list is on screen.
  A delete while the window isn't in front also gives a Windows notification (`ai_notify_deletes`, on by default; not in quiet hours).
  Inbox ideas, project notes and links are only in the results of their own tools. Never in any result or error: people,
  notes about people, project details, folders (a link to a folder shows without its path, in its title too; links from an AI must be http(s),
  since clicking one opens it) (`create_project` takes a client's name and only says whether it matched).
  Something open in an edit form can't be changed or deleted by an AI (saving the form would undo it): every form that
  edits a project, milestone, task, note or link calls `useEditing()` (`editing.svelte.ts`), and the tools
  `notBeingEdited()`. An argument a tool doesn't have is refused in Rust (`unknown_argument()`, mcp.rs).
  A stashed task or idea answers that it's in the Stash, without its text. Titles and names from an AI are at most 200
  characters (`MAX_TITLE` in ai.ts, also in the schemas), and `list_notes` gives at most 50,000 characters of text:
  the rest is read with `note_id` (and `part`). Tools that replace the user's text (`update_note`, `update_link`) are
  marked destructive like the deletes.
  Edit tools change only the given fields; emptying one takes
  `clear`, never null. The dev build has its own pipe and server name (`milestonespace-dev`); while an AI app is
  connected to it, its exe is locked and Rust can't rebuild. `cargo test --lib` covers the access levels, arguments and the pipe; `npm run test:ai` the tools and their Undo.
  The page treats every AI app alike (a picker with copy buttons, `apps` in `AiSettings.svelte`; formats differ per app): name none as the only one.
  Connect (`connect.rs`) runs an app's own "add MCP server" command: fixed in Rust, the page only passes the app's id; apps
  without one, or not found, get Copy. Keep both sides' commands the same. Test it only with the apps' settings folders pointed elsewhere (`real_apps`).
  Keep its text short. Change / Delete switches that need See (`NEEDS_SEE`) turn it on themselves; none is ever locked.
- Uncaught promise rejections show as an error toast from `+layout.svelte`, so pages don't
  need their own try/catch.
- `+layout.svelte` blocks WebView2's right-click menu in every window except in text fields (Cut / Copy /
  Paste stay). A custom right-click menu has to handle `contextmenu` itself.

## Desktop shell (`src-tauri/src/lib.rs`)

- Three windows share one capability (`capabilities/default.json`): `main` (starts hidden, shown in
  setup unless launched with `--hidden` by autostart), `quick` (created on the first quick
  capture, then only hidden/shown; `focus_quick()` gives it the keyboard via `focus_win.rs`, since `set_focus` alone
  sometimes left typing in the previous app or WebView2 without focus) and `widget` (the Today widget, shown at startup while `show_widget` is on,
  also with `--hidden`; toggled from the tray, Settings and the Today page with `set_widget_shown`). The widget
  never takes focus, has no taskbar entry, and is `always_on_bottom` (on the desktop) unless `widget_on_top`.
  `widget_win.rs` (Windows only) keeps it on screen through Win+D: Win32 event hooks undo its minimize and raise it
  while the desktop is in front (through Tauri's on-top/bottom setters, since tao forces a bottom window back down),
  then check once more 250 ms after the last event, since Show desktop's events come in no fixed order.
  While quick capture is open the widget (if on) is raised just under the box and goes back to its layer when the box
  hides, so every hide goes through Rust (`hide_quick`; the box calls `hideQuickCapture()`, never `appWindow.hide()`)
  and `widget_win::set_quick_open`.
  Neither `quick` nor `widget` draws its own border: Windows 11 rounds them and draws the line around the curve, and
  `applyWindowEdge()` (`windowEdge.svelte.ts` → `frame_win.rs`) gives it the theme's `--line-strong`. A CSS border there
  is square and gets cut at the corners; it's only the Windows 10 fallback.
  `tauri-plugin-window-state` keeps only its position and size (`window-state.json` / `window-state-dev.json`
  in the app config folder); the widget calls `save_widget_state` after a move or resize.
- Closing `main` hides it to the tray (Quit is in the tray menu), unless "Close to tray" is off.
- Global shortcut for quick capture: Ctrl+Shift+Space, but **Ctrl+Alt+Shift+Space in dev** so the
  dev build can run next to the installed one. Changeable in Settings (`set_quick_capture_keys`).
  Keep `DEFAULT_QUICK_CAPTURE_KEYS` in `lib.rs` and `settings.svelte.ts` in sync.
- `main` has `dragDropEnabled: false` (tauri.conf.json): otherwise WebView2 swallows the HTML5
  drag events the Kanban board (`TaskBoard.svelte`) uses.
- `main` has `decorations: false`: `TitleBar.svelte` (in `+layout.svelte`) draws the title bar with the date and time in the middle and
  minimize / maximize / close (`data-tauri-drag-region` drags; the window permissions are in the
  capability). Its close goes through `CloseRequested`, so "Close to tray" still applies.
- Release-only (`cfg(not(debug_assertions))`): single-instance (dev shares the identifier) and
  turning autostart on at first run (marker file `autostart-configured` in the app data folder), and while it's
  on, rewriting the Run entry with the current exe path on every start (`configure_autostart`), so a reinstall
  to another folder doesn't leave it pointing at a missing file.
- Windows talk through the `inbox-changed` event (`src/lib/inbox.svelte.ts`).
- The project header's GitHub button (R) opens `repoLink()` (`src/lib/links.ts`): the first GitHub-type link in
  Notes & links, else the first GitHub / GitLab / Bitbucket URL. `ProjectLinks`' `onchange` keeps it current.
- `open_in_vscode` command runs `code.cmd <folder>`, `open_in_terminal` opens Windows Terminal there (`wt.exe -d`, else PowerShell); "Open folder" uses the opener plugin (`src/lib/system.ts`).

## Style

- The "Aurora" redesign (claude.ai/design project "MilestoneSpace Redesign", file "Redesign v2"): roomy and
  friendly, Onest font (bundled via `@fontsource-variable/onest`, imported in `+layout.svelte`; no web font
  to load), 15px body text, large page titles. The window is a dark chrome with a title bar, and the sidebar
  and the page sit on it as two bordered panels. The default theme (Aurora) is neutral graphite with a blue
  accent (#2870e6: the design's #2f7bf5, darkened so white button text passes AA); red/orange only mean
  overdue, due soon, high priority or delete.
- Task rows: title and meta, priority, due date, and the round done toggle (`.check-round`) at the end, or at
  the start with `done_toggle_side: "left"` (Settings → Appearance; then `.row-actions-end`; the widget follows it too). Sun (Today; accent icon
  when planned), edit and delete float over the end of the row on hover or focus (`.row-actions` in app.css), so the details keep that space otherwise. Done tasks are dimmed to 50%
  until the row is hovered or focused.
- Type scale (app.css): `text-2xs` 12px badges/eyebrows, `text-xs` 13px meta, `text-ui` 14px buttons and
  subtitles, `text-sm` 15px body, `text-base` 16px section titles (`.card-title`), `text-figure` 24px stat numbers,
  `text-title` 28px page titles (every page, Today's greeting too). Nothing under 12px, and no `text-[…]` sizes.
  Radii: `rounded-inset` 5px (inside a control: segmented tab, kbd), `rounded-control` 6px, `rounded-item` 8px,
  `rounded-card` 10px, `rounded-dialog` 12px. Arbitrary radii only in miniatures (theme previews, title bar glyphs).
- The "Refine Aurora" pass followed the taste-skill (github.com/Leonxlnx/taste-skill) where it fits an app: one
  type scale, one radius scale, one card and card header, at most two boxes deep, the accent kept for what matters
  (the active project status is a dot, not an accent badge), skeletons shaped like what they stand for, and every
  control answering a press. Today keeps its three short stat tiles in a row (`StatCard`, the user's choice: a
  taller list pushed Coming up out of view).
- Colors are semantic tokens defined per theme in `app.css` (see the comment at its top): surfaces
  `chrome canvas sidebar surface raised field hover selected` (chrome: the window frame and wells), `track` (progress
  bars and rings), lines `line line-strong`, text
  `strong fg muted faint`, `accent accent-hover accent-text accent-text-strong on-accent` (text on accent
  buttons: dark in Dusk, so never `text-white` there),
  `danger danger-solid warning success`. Use only these (`bg-surface`, `text-faint`, `border-line`...),
  never Tailwind palette colors (`zinc-*`, `red-*`...), which don't follow the 6 themes or the accent
  picker (`theme.ts`). Every text token passes WCAG AA on every surface, chrome included (the light themes'
  accent picker shades too); keep it that way. The light themes give thin marks more weight through `--track`,
  `--toggle-border` (the done toggle's ring) and `--dot-ring` (`ProjectDot`'s edge); in dark themes those equal the
  old look. `--hover` stays about 0.045 OKLab lightness from `--raised` in every theme (as in the light ones), or
  hovers vanish in dialogs, menus and toasts; `--selected` a step past it, and `--faint` must still pass AA on it.
- No UI libraries, no heavy animations: transitions are 150 ms with `ease-ui` (`ms()` in `src/lib/motion.ts`, 0
  with reduced motion, followed live; `msOut()` 120 ms for things leaving, like a closing dialog). Animate only
  transform and opacity (plus colors). Controls use `transition-control` (an `@utility`: colors, translate, scale,
  opacity, never the outline) and answer a press: `.btn`, `.pill`, `.chip` and nav links move down 1px, `.icon-btn`
  scales to 92%, `.check-round` and the `.switch` knob to 88%. Linked cards lift 2px on hover (`.card-link`), list
  reorders use `animate:flip` with `ms()`, and sections that open (Stash, milestone tasks, Done) use `slide` and a
  chevron that rotates. Depth is a 1px line plus `--card-edge` (`shadow-card`; a faint top highlight in dark
  themes, a soft shadow in light ones). Icons are inline Lucide SVGs in `Icon.svelte`; add new ones from Lucide.
- Shared classes in `src/app.css`: `.page` (+ `.page-narrow`; page width and padding, header and content),
  `.btn` + `.btn-primary/-secondary/-soft/-ghost/-danger/-danger-ghost/-sm/-lg` (`-lg` = a page header's
  main action; the header's other buttons take its height, `h-10.5`), `.icon-btn(-danger)`, `.input(-sm)`, `.card`,
  `.card-header` (every card's title bar), `.card-title`, `.card-link` (a card that is one link: lifts on hover),
  `.card-danger` / `.card-accent` (tinted cards: Needs attention, Getting started), `.project-card` (the Projects
  page's cards: a faint tint of the project's color, set as `--tint`. Dark themes mix 2.5% of it into the surface;
  light themes, whose surface is itself colored (mixing made blue cards look white on Sand), take the surface's
  lightness `--project-card-l`, chroma 0.0075 and the project's hue via `oklch(from …)`, so every card is equally faint), `.count`,
  `.list-row`, `.reveal` (buttons that fade in while their `group` row or card is hovered or holds the focus; Tab
  still reaches them), `.toolbar` (filters above a list: every control 36px), `.add-bar` (Inbox and General
  tasks' one-line add form), `.eyebrow`, `.kbd(-sm)`, `.badge`, `.chip`, `.pill(-on)` (filters, via `FilterPills`),
  `.checkbox`, `.check-round` (task/milestone done toggle), `.switch`, `.link`, `.menu` / `.menu-item(-active)`
  (every dropdown list). Reuse them instead of repeating long class lists. `select.input` uses customizable select
  (`appearance: base-select`, WebView2/Chromium 135+): the app's chevron and a `.menu`-style list, so a custom
  dropdown (like `PeoplePicker`'s popover, anchored with CSS anchor positioning) must look the same.
  The global `:focus-visible` ring is the accent; don't remove outlines without a replacement.
- Narrow windows (< 960 px) collapse the sidebar to icons (`sidebar.svelte.ts`, also `[`);
  use `lg:`/`xl:` to hide secondary columns and button labels when space is short.
- Every project has a color; show it with `ProjectDot` (small rounded square) next to project names, or
  `ProjectAvatar` (first letter on a tint) on cards and headers. `Tabs` is a segmented control
  (`variant="underline"` for the project page tabs); `PageHeader` takes `eyebrow`, `back` and `narrow`;
  `help` is the page's description, shown in a `HelpTip` tooltip from a ? after the title (no line under it; only
  Today's live status uses `subtitle`).

## Website

- `website/` is the landing page, a separate SvelteKit project (own `package.json`, `npm install` inside it;
  prerendered static site). Its `README.md` explains the layout. The app's build, `npm run check` and
  Tailwind (`@source not "../website"` in `src/app.css`) leave it out; check it with `npm run check` and
  `npm run build` inside `website/`.
- It imports the screenshots from `docs/screenshots` and the icon from `src-tauri/icons` (no copies), and
  uses the app's Aurora color tokens and Onest font. Copy lives in `website/src/lib/content.ts`, with the regions of the
  screenshots shown close up (`closeUps`: check them after retaking one). `VITE_HIDE_DEV_BADGE=1` hides the DEV badge for
  screenshots. The YouTube video loads only when clicked. `aiPermissions` there copies the app's default AI switches.
- Deployed to GitHub Pages by `.github/workflows/website.yml` on pushes to `main` that touch `website/`,
  `docs/screenshots/` or `src-tauri/icons/`. It's served from `/milestone-space` (`BASE_PATH`), so links use
  `resolve()` from `$app/paths`, never a bare `/...`.

## Notes

- The Rust crate is `milestonespace` (`milestonespace_lib`); until 0.4 it was `client-tracker`. The exe is
  `MilestoneSpace.exe` (`mainBinaryName` in tauri.conf.json); old installs have `client-tracker.exe`.
- Windows: the Bash tool is Git Bash, PowerShell is also available.
