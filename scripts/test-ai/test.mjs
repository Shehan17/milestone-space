/**
 * `npm run test:ai`: the AI tools (src/lib/ai.ts) and their Undo, run for real through db.ts and every migration on a
 * database in memory. Tauri is replaced by sql.mjs and tauri.mjs, so the app's own data is never opened. What Rust
 * checks (the switches, unknown arguments) is covered by `cargo test --lib`.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createServer } from "vite";

const file = (path) => fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/");

// The theme is applied to the page after a backup saves the settings: here that goes nowhere.
let inFront = true;
const nothing = new Proxy(function () {}, {
  get: (_, key) => (key === "hasFocus" ? () => inFront : key === Symbol.toPrimitive ? () => "" : nothing),
  set: () => true,
  apply: () => nothing,
});
globalThis.document = nothing;
const stored = new Map([
  ["milestonespace.aiChanges", JSON.stringify([{ at: "2026-01-01T00:00:00.000Z", message: "From last time", undone: false }, { bad: 1 }, null])],
]);
globalThis.localStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
  removeItem: (key) => stored.delete(key),
};

let vite, raw, state, db, activity, backup, startEditing;

before(async () => {
  vite = await createServer({
    configFile: false,
    root: file("../.."),
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [svelte({ configFile: false })],
    resolve: {
      alias: [
        { find: "@tauri-apps/plugin-sql", replacement: file("sql.mjs") },
        { find: /^(@tauri-apps|\$app)\/.*/, replacement: file("tauri.mjs") },
        { find: "$lib", replacement: file("../../src/lib") },
      ],
    },
  });
  ({ raw } = await vite.ssrLoadModule(file("sql.mjs")));
  ({ state } = await vite.ssrLoadModule(file("tauri.mjs")));
  db = await vite.ssrLoadModule("/src/lib/db.ts");
  activity = await vite.ssrLoadModule("/src/lib/aiActivity.svelte.ts");
  backup = await vite.ssrLoadModule("/src/lib/backup.svelte.ts");
  ({ startEditing } = await vite.ssrLoadModule("/src/lib/editing.svelte.ts"));
  const { answerAiRequests } = await vite.ssrLoadModule("/src/lib/ai.ts");
  await db.initDb();
  answerAiRequests();
});
after(() => vite.close());

let nextId = 1;
/** A request as Rust sends it. Resolves to { ok } or { error }. */
function ask(tool, args = {}, expires_at = Date.now() + 20_000) {
  return new Promise((resolve) => {
    const id = nextId++;
    state.waiting.set(id, resolve);
    state.onRequest({ payload: { id, tool, args, expires_at } });
  });
}
async function call(tool, args) {
  const reply = await ask(tool, args);
  assert.equal(reply.error, undefined, tool);
  return JSON.parse(reply.ok);
}
const latest = () => activity.aiChanges()[0];
const undo = (change = latest()) => activity.undoAiChange(change.id);
const wasUndone = (change) => activity.aiChanges().find((c) => c.id === change.id).undone;
const row = (table, id) => ({ ...raw.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) });

const newProject = async (name = "Project") => (await call("create_project", { name })).added_project_id;
const newTask = async (args) => (await call("add_task", { title: "Task", ...args })).added_task_id;
const newMilestone = async (project_id) => (await call("create_milestone", { project_id, title: "Milestone" })).added_milestone_id;
const LONG_AGO = "2026-01-01 00:00:00";
/** Ticked by hand, without tasks, a while ago. */
async function doneMilestone(project_id) {
  const id = await newMilestone(project_id);
  await call("complete_milestone", { milestone_id: id });
  raw.prepare("UPDATE milestones SET completed_at = ? WHERE id = ?").run(LONG_AGO, id);
  return id;
}
function assertDoneLongAgo(id) {
  const { is_done, completed_at } = row("milestones", id);
  assert.deepEqual({ is_done, completed_at }, { is_done: 1, completed_at: LONG_AGO });
}

test("changes from before a restart are listed, without Undo", async () => {
  const list = activity.aiChanges();
  assert.deepEqual(list.map((c) => [c.message, c.canUndo]), [["From last time", false]]);
  await undo(list[0]);
  assert.equal(wasUndone(list[0]), false);
});

test("the list keeps the last 200 changes, all with Undo", async () => {
  const saved = () => JSON.parse(stored.get("milestonespace.aiChanges"));
  const first = await newTask({ title: "First" });
  for (let i = 1; i < 200; i++) await newTask();
  const oldest = activity.aiChanges().at(-1);
  assert.equal(activity.aiChanges().length, 200);
  assert.match(oldest.message, /First/);
  await undo(oldest);
  assert.equal(raw.prepare("SELECT 1 FROM tasks WHERE id = ?").get(first), undefined);
  assert.equal(saved().length, 200);
  assert.equal(saved().at(-1).undone, true);
  await newTask();
  assert.equal(activity.aiChanges().length, 200);
});

test("undoing a task added to a done milestone without tasks makes it done again", async () => {
  const project_id = await newProject();
  const milestone_id = await doneMilestone(project_id);
  await newTask({ milestone_id });
  assert.equal(row("milestones", milestone_id).is_done, 0);
  await undo();
  assertDoneLongAgo(milestone_id);

  await call("add_tasks", { tasks: [{ title: "a", milestone_id }, { title: "b", milestone_id }] });
  await undo();
  assertDoneLongAgo(milestone_id);

  const idea_id = (await call("add_inbox_idea", { text: "Idea" })).added_idea_id;
  await call("inbox_to_task", { idea_id, milestone_id });
  await undo();
  assertDoneLongAgo(milestone_id);
  assert.equal(row("inbox_items", idea_id).text, "Idea");

  const task_id = await newTask({ project_id });
  await call("update_task", { task_id, milestone_id });
  await undo();
  assertDoneLongAgo(milestone_id);
});

test("undoing a task added to a milestone its tasks finished keeps its date", async () => {
  const milestone_id = await newMilestone(await newProject());
  await call("complete_task", { task_id: await newTask({ milestone_id }) });
  raw.prepare("UPDATE milestones SET completed_at = ? WHERE id = ?").run(LONG_AGO, milestone_id);
  await newTask({ milestone_id });
  await undo();
  assertDoneLongAgo(milestone_id);
});

test("an Undo leaves the milestone open while it has another open task", async () => {
  const milestone_id = await doneMilestone(await newProject());
  await newTask({ milestone_id });
  const change = latest();
  await newTask({ milestone_id });
  await undo(change);
  assert.equal(row("milestones", milestone_id).is_done, 0);
});

test("an edit can't be undone into something deleted since", async () => {
  const [from, to] = [await newProject("From"), await newProject("To")];
  const moved = await newTask({ project_id: from });
  await call("update_task", { task_id: moved, project_id: to });
  let change = latest();
  await db.deleteProject(from);
  await undo(change);
  assert.equal(wasUndone(change), false);
  assert.equal(row("tasks", moved).project_id, to);

  const milestone_id = await newMilestone(to);
  const taken = await newTask({ milestone_id });
  await call("update_task", { task_id: taken, clear: ["milestone"] });
  change = latest();
  await db.deleteMilestone(milestone_id);
  await undo(change);
  assert.equal(wasUndone(change), false);

  const category = await db.addCategory({ name: "Old", description: "", icon: "user", for_clients: false });
  const project_id = (await call("create_project", { name: "P", category: "Old" })).added_project_id;
  await call("update_project", { project_id, category: "Personal" });
  change = latest();
  await db.deleteCategory(category, 2);
  await undo(change);
  assert.equal(wasUndone(change), false);

  const client_id = await db.addClient({ name: "Acme", role: "client", email: "", phone: "" });
  const forClient = (await call("create_project", { name: "C", category: "Freelance", client: "Acme" })).added_project_id;
  await call("update_project", { project_id: forClient, category: "Personal" });
  change = latest();
  await db.deleteClient(client_id);
  await undo(change);
  assert.equal(wasUndone(change), false);
});

test("an edit is undone, unless the user changed the row since", async () => {
  const task_id = await newTask({ priority: "low", due_date: "2027-01-01" });
  await call("update_task", { task_id, title: "New", priority: "high", clear: ["due_date"] });
  await undo();
  const { title, priority, due_date } = row("tasks", task_id);
  assert.deepEqual({ title, priority, due_date }, { title: "Task", priority: "low", due_date: "2027-01-01" });

  await call("update_task", { task_id, title: "New" });
  const change = latest();
  await new Promise((resolve) => setTimeout(resolve, 5)); // updated_at has milliseconds
  await db.setTasksPlanned([task_id], "2027-01-02");
  await undo(change);
  assert.equal(wasUndone(change), false);
  assert.equal(row("tasks", task_id).title, "New");
});

test("a deleted project comes back whole, and stays when the backup fails", async () => {
  const project_id = await newProject("Whole");
  const person = await db.addClient({ name: "Zed Secret", role: "team", email: "zed@secret.example", phone: "" });
  const milestone_id = await newMilestone(project_id);
  const mentions = [{ client_id: person, name: "Zed Secret", contact: "zed@secret.example" }];
  await db.addTask({ project_id, milestone_id, title: "t", priority: "low", due_date: null, status: "todo", mentions });
  await call("add_note", { project_id, title: "n", content: "Buy apples" });
  await call("add_link", { project_id, title: "repo", url: "github.com/a/b" });
  await db.addProjectDetail({ project_id, label: "Login", value: "hunter2" });

  state.backupFails = true;
  const refused = await ask("delete_project", { project_id, name: "Whole" });
  state.backupFails = false;
  assert.match(refused.error, /Nothing was deleted/);
  assert.doesNotMatch(refused.error, /Private/);

  // updated_at is new: coming back counts as an edit.
  const copy = async () => JSON.parse(JSON.stringify(await db.copyProject(project_id), (key, value) => (key === "updated_at" ? undefined : value)));
  const whole = await copy();
  assert.equal(whole.notes[0].content, "Buy apples");
  await call("delete_project", { project_id, name: "Whole" });
  assert.equal(await db.getProject(project_id), null);
  await undo();
  assert.deepEqual(await copy(), whole);

  // And nothing about people or details is ever in a result.
  const results = [];
  for (const tool of ["list_notes", "list_links"]) results.push(await call(tool, { project_id }));
  results.push(await call("list_tasks", { project_id, include_done: true }), await call("list_projects"), await call("list_inbox"));
  assert.doesNotMatch(JSON.stringify(results), /Zed|secret\.example|hunter2/);
});

test("something open in an edit form is left alone", async () => {
  const project_id = await newProject("Open");
  const milestone_id = await newMilestone(project_id);
  const task_id = await newTask({ milestone_id });
  const count = activity.aiChanges().length;
  const close = startEditing({ table: "tasks", id: task_id });
  for (const [tool, args] of [
    ["update_task", { task_id, title: "New" }],
    ["complete_task", { task_id }],
    ["delete_task", { task_id, title: "Task" }],
    ["delete_milestone", { milestone_id, title: "Milestone" }],
    ["delete_project", { project_id, name: "Open" }],
  ]) {
    assert.match((await ask(tool, args)).error ?? "", /open for editing/, tool);
  }
  assert.equal(activity.aiChanges().length, count);
  // Something else in the project can still change.
  await call("update_milestone", { milestone_id, title: "Renamed" });
  close();
  await call("update_task", { task_id, title: "New" });
  assert.equal(row("tasks", task_id).title, "New");
});

test("only web addresses become links", async () => {
  const project_id = await newProject();
  for (const url of ["javascript:alert(1)", "file:///C:/x.exe", "C:\\x.exe", "\\\\server\\x", "//server/x", "ms-settings:x"]) {
    assert.ok((await ask("add_link", { project_id, title: "l", url })).error, url);
  }
});

test("titles have a longest length", async () => {
  const project_id = await newProject();
  const task_id = await newTask();
  const long = "x".repeat(201);
  for (const [tool, args] of [
    ["add_task", { title: long }],
    ["add_tasks", { tasks: [{ title: long }] }],
    ["update_task", { task_id, title: long }],
    ["create_milestone", { project_id, title: long }],
    ["add_note", { project_id, title: long }],
    ["add_link", { project_id, title: long, url: "https://example.com" }],
    ["create_project", { name: long }],
    ["update_project", { project_id, name: long }],
  ]) {
    assert.match((await ask(tool, args)).error ?? "", /too long/, tool);
  }
  await newTask({ title: "x".repeat(200) });

  const idea_id = await db.addInboxItem(long);
  assert.match((await ask("inbox_to_task", { idea_id })).error, /Give a title/);
  await call("inbox_to_task", { idea_id, title: "Short" });
});

test("something stashed is said to be, without its text", async () => {
  const task_id = await newTask({ title: "Private plan" });
  await db.stashTask(task_id);
  const idea_id = await db.addInboxItem("Private idea");
  await db.stashInboxItem(idea_id);
  for (const [tool, args] of [["complete_task", { task_id }], ["update_task", { task_id, title: "x" }], ["inbox_to_task", { idea_id }]]) {
    const { error } = await ask(tool, args);
    assert.match(error, /Stash/, tool);
    assert.doesNotMatch(error, /Private/, tool);
  }
});

test("a folder path in a link's title isn't shared", async () => {
  const project_id = await newProject();
  const url = "D:\\Clients\\Zed";
  for (const title of [url, `Files in ${url}`, "\\\\server\\Zed", "D:/Clients/Zed"]) await db.addProjectLink({ project_id, title, url, type: "other" });
  await db.addProjectLink({ project_id, title: "https://example.com/a", url: "https://example.com/a", type: "website" });
  const { links } = await call("list_links", { project_id });
  assert.doesNotMatch(JSON.stringify(links), /Zed/);
  assert.equal(links.at(-1).title, "https://example.com/a");
  const deleted = await call("delete_link", { link_id: links[0].id, title: links[0].title });
  assert.doesNotMatch(JSON.stringify(deleted), /Zed/);
});

test("list_notes stays small, and long notes come in parts", async () => {
  const project_id = await newProject();
  const add = (title, content) => db.addNote({ type: "project", id: project_id }, { title, content, color: null });
  const long = await add("Long", `${"a".repeat(50_000)}${"b".repeat(50_000)}c`);
  for (let i = 0; i < 10; i++) await add(`Note ${i}`, "y".repeat(20_000));
  await add("", "z".repeat(1000));
  const reply = await call("list_notes", { project_id });
  assert.equal(reply.notes.length, 12);
  assert.ok(JSON.stringify(reply).length < 60_000);
  assert.ok(reply.notes.every((n) => n.name.length <= 200));
  assert.equal(reply.notes.find((n) => n.id === long).length, 100_001);

  let text = "";
  for (let part = 1; part <= 3; part++) text += (await call("list_notes", { note_id: long, part })).note.content;
  assert.equal(text, `${"a".repeat(50_000)}${"b".repeat(50_000)}c`);
  assert.ok((await ask("list_notes", { note_id: long, part: 4 })).error);
  assert.ok((await ask("list_notes")).error);
  // A person's note reads as not there.
  const person = await db.addClient({ name: "Pat", role: "team", email: "", phone: "" });
  const theirs = await db.addNote({ type: "client", id: person }, { title: "Secret", content: "x", color: null });
  assert.doesNotMatch((await ask("list_notes", { note_id: theirs })).error, /Secret/);
});

test("deletes while the app isn't in front give one notification", async () => {
  const { settings } = await vite.ssrLoadModule("/src/lib/settings.svelte.ts");
  const wait = () => new Promise((resolve) => setTimeout(resolve, 3200));
  const remove = async () => call("delete_task", { task_id: await newTask(), title: "Task" });
  await remove();
  inFront = false;
  settings.ai_notify_deletes = false;
  await remove();
  settings.ai_notify_deletes = true;
  await remove();
  await remove();
  await wait();
  assert.deepEqual(state.notifications.map((n) => n.title), ["AI deleted 2 things"]);
  // Quiet hours all day.
  Object.assign(settings, { quiet_hours: true, quiet_start: "00:00", quiet_end: "24:00" });
  await remove();
  await wait();
  assert.equal(state.notifications.length, 1);
  settings.quiet_hours = false;
  inFront = true;
});

test("changes count as unseen until the list was looked at", async () => {
  activity.markAiChangesSeen();
  assert.equal(activity.unseenAiChanges(), 0);
  await newTask();
  await newTask();
  assert.equal(activity.unseenAiChanges(), 2);
  await undo();
  assert.equal(activity.unseenAiChanges(), 1);
  activity.markAiChangesSeen();
  assert.equal(activity.unseenAiChanges(), 0);
  assert.ok(JSON.parse(stored.get("milestonespace.aiChanges")).every((c) => c.seen));
});

test("deleting all data empties the list too", async () => {
  await newTask();
  await backup.deleteEverything();
  assert.equal(activity.aiChanges().length, 0);
  assert.equal(stored.has("milestonespace.aiChanges"), false);
});

test("a request nobody waits for any more is skipped", async () => {
  ask("add_task", { title: "Too late" }, Date.now() - 1);
  assert.equal((await call("list_tasks", { search: "Too late" })).tasks.length, 0);
});
