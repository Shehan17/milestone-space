/**
 * The tools AI apps can use (Settings › AI access). An AI app starts the MCP helper (src-tauri/src/mcp.rs), which
 * passes each call to the running app; Rust checks the user's switches (ai.rs) and sends it here as "ai-request".
 * Only the main window answers. Everything goes through db.ts, so the app's own rules apply (milestones follow their
 * tasks, completion dates...). Every change goes through recordAiChange() (aiActivity.svelte.ts): a toast, and Undo.
 *
 * Tool names, arguments and the switches they need are declared in mcp.rs: keep both the same. Values come from an AI,
 * so check them here. Results go to the AI's provider: they never have people (names, emails, phones), notes about
 * people, project details or folders, not in error messages either. Inbox ideas, project notes and links come only from
 * their own tools, which have their own switches.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { inTurn, recordAiChange } from "./aiActivity.svelte";
import { backupNow } from "./backup.svelte";
import { dayFromToday, toDateString, todayString } from "./dates";
import {
  addInboxItem,
  addMilestone,
  addNote,
  addProject,
  addProjectLink,
  addTask,
  copyProject,
  deleteInboxItem,
  deleteMilestone,
  deleteMilestoneWithUndo,
  deleteNote,
  deleteProject,
  deleteProjectLink,
  deleteTask,
  editTask,
  getCategories,
  getClients,
  getInboxItems,
  getStashedInboxItems,
  getStashedTasks,
  getMilestones,
  getNotes,
  getProject,
  getProjectLink,
  getProjectLinks,
  getProjectNote,
  getProjects,
  getTasks,
  milestoneTaskIds,
  projectHasContent,
  rememberMilestoneDates,
  restoreProject,
  rowStamps,
  setMilestoneDone,
  setTaskDone,
  updateMilestone,
  updateNote,
  updateProject,
  updateProjectLink,
  type RowRef,
} from "./db";
import { beingEdited } from "./editing.svelte";
import { isLocalPath, linkError, normalizeUrl } from "./links";
import { settings } from "./settings.svelte";
import { errorText, toast } from "./toast.svelte";
import { LINK_TYPES, PRIORITIES, PROJECT_COLORS, PROJECT_STATUSES, byTodayOrder, inShownProject, validCategoryId } from "./types";
import type { Category, InboxItem, LinkType, Milestone, MilestoneInput, Note, NoteInput, Priority, Project, ProjectInput, ProjectLink, ProjectLinkInput, ProjectStatus, Task, TaskInput, TaskStatus } from "./types";

type Args = Record<string, unknown>;

interface AiRequest {
  id: number;
  tool: string;
  args: Args;
  /** Milliseconds since 1970. After it the AI was told there is no answer (ai.rs). */
  expires_at: number;
}

// ----- Arguments. A missing one and null are the same; the errors are read by the AI. -----

function textArg(args: Args, name: string): string | null {
  const value = args[name] ?? null;
  if (value === null) return null;
  if (typeof value !== "string") throw new Error(`${name} must be text.`);
  return value.trim() || null;
}

function requiredText(args: Args, name: string): string {
  const value = textArg(args, name);
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

/** Titles are one line in the app. */
const oneLine = (text: string) => text.replace(/\s+/g, " ");

/** Also in the schemas (mcp.rs), but not every AI app keeps to those. */
const MAX_TITLE = 200;

function titleArg(args: Args, name = "title"): string | null {
  const value = textArg(args, name);
  if (value === null) return null;
  const title = oneLine(value);
  if (title.length > MAX_TITLE) throw new Error(`${name} is too long: ${title.length} characters, the most is ${MAX_TITLE}.`);
  return title;
}

function requiredTitle(args: Args, name = "title"): string {
  const title = titleArg(args, name);
  if (!title) throw new Error(`${name} is required.`);
  return title;
}

function idArg(args: Args, name: string): number | null {
  const value = args[name] ?? null;
  if (value === null) return null;
  if (!Number.isInteger(value)) throw new Error(`${name} must be a whole number.`);
  return value as number;
}

function requiredId(args: Args, name: string): number {
  const value = idArg(args, name);
  if (value === null) throw new Error(`${name} is required.`);
  return value;
}

function flagArg(args: Args, name: string): boolean {
  const value = args[name] ?? false;
  if (typeof value !== "boolean") throw new Error(`${name} must be true or false.`);
  return value;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

function limitArg(args: Args): number {
  const limit = idArg(args, "limit") ?? DEFAULT_LIMIT;
  if (limit < 1 || limit > MAX_LIMIT) throw new Error(`limit must be from 1 to ${MAX_LIMIT}.`);
  return limit;
}

/** The first `limit` items, and how many there are when that isn't all of them. */
function cut<T>(items: T[], limit: number) {
  return { shown: items.slice(0, limit), more: items.length > limit ? { showing: `The first ${limit} of ${items.length}` } : {} };
}

/** "YYYY-MM-DD" and a day that exists (not 2026-02-31). */
function dateArg(args: Args, name: string): string | null {
  const value = textArg(args, name);
  if (value === null) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || toDateString(new Date(y, m - 1, d)) !== value) {
    throw new Error(`${name} must be a real date as YYYY-MM-DD.`);
  }
  return value;
}

function priorityArg(args: Args): Priority | null {
  const value = textArg(args, "priority");
  if (value !== null && !PRIORITIES.includes(value as Priority)) throw new Error("priority must be low, medium or high.");
  return value as Priority | null;
}

async function existingTask(id: number): Promise<Task> {
  const task = (await getTasks()).find((t) => t.id === id);
  if (task) return task;
  if ((await getStashedTasks()).some((t) => t.id === id)) throw new Error(`Task ${id} is ${IN_STASH}`);
  throw new Error(`There is no task with id ${id}. Use list_tasks to find it.`);
}

/** Stashed things are hidden everywhere else in the app, so their text isn't given either. */
const IN_STASH = "in the Stash (parked for later), so it can't be changed here. The user can take it out in MilestoneSpace.";

async function existingIdea(id: number): Promise<InboxItem> {
  const idea = (await getInboxItems()).find((item) => item.id === id);
  if (idea) return idea;
  if ((await getStashedInboxItems()).some((item) => item.id === id)) throw new Error(`Idea ${id} is ${IN_STASH}`);
  throw new Error(`There is no idea with id ${id} in the Inbox. Use list_inbox to find it.`);
}

async function existingMilestone(id: number) {
  const milestone = (await getMilestones()).find((m) => m.id === id);
  if (!milestone) throw new Error(`There is no milestone with id ${id}. list_tasks with a project_id lists them.`);
  return milestone;
}

async function existingProject(id: number): Promise<Project> {
  const project = await getProject(id);
  if (!project) throw new Error(`There is no project with id ${id}. Use list_projects to find it.`);
  return project;
}

/** The fields to empty. Its own argument, since AIs often send null for "not mentioned". */
function clearArg(args: Args, allowed: string[]): string[] {
  const clear = args.clear ?? [];
  if (!Array.isArray(clear) || clear.some((field) => !allowed.includes(field))) {
    throw new Error(`clear must be a list of: ${allowed.join(", ")}.`);
  }
  return clear;
}

/** Refuses a field that is both given and in `clear`. */
function notBoth(clear: string[], values: Record<string, unknown>) {
  for (const [field, value] of Object.entries(values)) {
    if (value !== null && clear.includes(field)) throw new Error(`${field} can't be both set and cleared.`);
  }
}

/** An SQLite datetime (UTC) as the user's local day. */
const localDay = (utc: string) => toDateString(new Date(`${utc.replace(" ", "T")}Z`));

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ----- Tools -----

function taskResult(t: Task) {
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    due_date: t.due_date,
    planned_for: t.planned_for,
    ...(t.completed_at && { completed_on: localDay(t.completed_at) }),
    /** null: a General task. */
    project: t.project_id === null ? null : { id: t.project_id, name: t.project_name },
    milestone: t.milestone_id === null ? null : { id: t.milestone_id, title: t.milestone_title },
  };
}

async function listProjects(args: Args) {
  const withCompleted = flagArg(args, "include_completed");
  const projects = await getProjects();
  return {
    projects: projects
      .filter((p) => withCompleted || p.status !== "completed")
      .map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        status: p.status,
        category: p.category_name,
        deadline: p.deadline,
        open_tasks: p.open_task_count,
        total_tasks: p.task_count,
      })),
  };
}

/** What create_project and update_project need to know about a category. */
async function listCategories() {
  const categories = await getCategories();
  const usual = validCategoryId(settings.default_category_id, categories);
  return {
    categories: categories.map((c) => ({
      name: c.name,
      description: c.description,
      for_clients: c.for_clients,
      ...(c.id === usual && { is_default: true }),
    })),
  };
}

const TASK_VIEWS = ["today", "overdue", "upcoming", "general", "all", "completed"];
/** "upcoming" and "completed" look this many days ahead and back. */
const VIEW_DAYS = 7;

async function listTasks(args: Args) {
  const view = textArg(args, "view");
  const projectId = idArg(args, "project_id");
  const withDone = flagArg(args, "include_done");
  if (view !== null && !TASK_VIEWS.includes(view)) throw new Error(`view must be one of: ${TASK_VIEWS.join(", ")}.`);
  const search = textArg(args, "search")?.toLowerCase() ?? null;
  const limit = limitArg(args);
  if (view === null && projectId === null && search === null) {
    throw new Error(`Give a view (${TASK_VIEWS.join(", ")}), a project_id or a search.`);
  }

  const project = projectId === null ? null : await existingProject(projectId);
  const today = todayString();
  let tasks = (await getTasks(projectId ?? undefined)).filter((t) =>
    view === "completed" ? t.is_done : withDone || !t.is_done
  );
  if (search !== null) tasks = tasks.filter((t) => t.title.toLowerCase().includes(search));
  if (view === "general") tasks = tasks.filter((t) => t.project_id === null);
  if (view === "completed") {
    // Tasks done before the app kept the date have none: left out.
    const since = dayFromToday(-VIEW_DAYS);
    tasks = tasks
      .filter((t) => t.completed_at !== null && localDay(t.completed_at) >= since)
      .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  }
  if (view === "today" || view === "overdue" || view === "upcoming" || (view === "all" && projectId === null)) {
    // As on the Today page: a completed project's tasks no longer count as due.
    const open = new Set((await getProjects()).filter((p) => p.status !== "completed").map((p) => p.id));
    const due = (t: Task) => t.due_date !== null && inShownProject(t, open);
    const until = dayFromToday(VIEW_DAYS);
    if (view === "today") tasks = tasks.filter((t) => t.planned_for === today || (due(t) && t.due_date === today)).sort(byTodayOrder);
    else if (view === "overdue") tasks = tasks.filter((t) => due(t) && t.due_date! < today);
    else if (view === "upcoming") tasks = tasks.filter((t) => due(t) && t.due_date! >= today && t.due_date! <= until);
    else tasks = tasks.filter((t) => inShownProject(t, open));
  }
  const { shown, more } = cut(tasks, limit);
  return {
    today,
    ...more,
    tasks: shown.map(taskResult),
    ...(project && {
      project: { id: project.id, name: project.name },
      milestones: (await getMilestones(project.id)).map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        start_date: m.start_date,
        due_date: m.due_date,
        done: m.is_done,
      })),
    }),
  };
}

/** The milestones tasks are on, once each: they change with their tasks (recordAiChange's `alongside`). */
function milestoneRows(ids: (number | null)[]): RowRef[] {
  return [...new Set(ids)].filter((id) => id !== null).map((id) => ({ table: "milestones", id }));
}

const ROW_NAMES: Record<RowRef["table"], string> = {
  projects: "project",
  milestones: "milestone",
  tasks: "task",
  inbox_items: "idea",
  notes: "note",
  project_links: "link",
};

/** Refuses a change to something the user has open in an edit form: saving the form would silently undo it. */
function notBeingEdited(rows: RowRef[]) {
  const row = rows.find(beingEdited);
  if (!row) return;
  const what = `${rows.length > 1 ? "a" : "this"} ${ROW_NAMES[row.table]}${rows.length > 1 ? " that this would change" : ""}`;
  throw new Error(`Nothing was changed: the user has ${what} open for editing in MilestoneSpace. Ask them to save or close it, then try again.`);
}

interface NewTask {
  input: TaskInput;
  plannedFor: string | null;
}

/** Checks a new task's arguments. `milestones` and `projects`: all of them, so a list of tasks reads them once. */
function newTask(args: Args, givenTitle: string | null, projects: Project[], milestones: Milestone[]): NewTask {
  const title = givenTitle ?? requiredTitle(args);
  let projectId = idArg(args, "project_id");
  const milestoneId = idArg(args, "milestone_id");
  if (projectId !== null && !projects.some((p) => p.id === projectId)) {
    throw new Error(`There is no project with id ${projectId}. Use list_projects to find it.`);
  }
  if (milestoneId !== null) {
    const milestone = milestones.find((m) => m.id === milestoneId);
    if (!milestone) throw new Error(`There is no milestone with id ${milestoneId}. list_tasks with a project_id lists them.`);
    projectId ??= milestone.project_id;
    if (milestone.project_id !== projectId) throw new Error(`Milestone ${milestoneId} belongs to another project (${milestone.project_id}).`);
  }
  return {
    input: {
      project_id: projectId,
      milestone_id: milestoneId,
      title,
      priority: priorityArg(args) ?? settings.default_priority,
      due_date: dateArg(args, "due_date"),
      status: "todo",
    },
    plannedFor: flagArg(args, "plan_for_today") ? todayString() : null,
  };
}

async function addTaskTool(args: Args) {
  const { input, plannedFor } = newTask(args, null, await getProjects(), await getMilestones());
  const alongside = milestoneRows([input.milestone_id]);
  const before = await rowStamps(alongside);
  const restoreMilestones = await rememberMilestoneDates([input.milestone_id]);
  const id = await addTask(input, plannedFor);
  await recordAiChange({
    message: `AI added the task “${input.title}”`,
    rows: [{ table: "tasks", id }],
    alongside,
    before,
    undo: async () => {
      await deleteTask(id);
      await restoreMilestones();
    },
  });
  return { added_task_id: id, project_id: input.project_id, milestone_id: input.milestone_id };
}

const MAX_NEW_TASKS = 50;

/** All or none: every task is checked before the first is added. */
async function addTasksTool(args: Args) {
  const list = args.tasks;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_NEW_TASKS) {
    throw new Error(`tasks must be a list of 1 to ${MAX_NEW_TASKS} tasks.`);
  }
  const projects = await getProjects();
  const milestones = await getMilestones();
  const tasks = list.map((item: unknown, i) => {
    try {
      if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error("it must be an object with a title.");
      return newTask(item as Args, null, projects, milestones);
    } catch (e) {
      throw new Error(`Nothing was added. Task ${i + 1}: ${errorText(e)}`);
    }
  });

  const alongside = milestoneRows(tasks.map((t) => t.input.milestone_id));
  const before = await rowStamps(alongside);
  const restoreMilestones = await rememberMilestoneDates(tasks.map((t) => t.input.milestone_id));
  const ids: number[] = [];
  const removeAll = async () => {
    for (const id of ids) await deleteTask(id);
    await restoreMilestones();
  };
  try {
    for (const { input, plannedFor } of tasks) ids.push(await addTask(input, plannedFor));
  } catch (e) {
    await removeAll();
    throw e;
  }
  const projectIds = new Set(tasks.map((t) => t.input.project_id));
  const project = projectIds.size === 1 ? projects.find((p) => projectIds.has(p.id)) : undefined;
  await recordAiChange({
    message: `AI added ${ids.length === 1 ? "1 task" : `${ids.length} tasks`}${project ? ` to ${project.name}` : ""}`,
    rows: ids.map((id) => ({ table: "tasks", id })),
    alongside,
    before,
    undo: removeAll,
  });
  return { added: tasks.map(({ input }, i) => ({ id: ids[i], title: input.title })) };
}

const CLEARABLE = ["due_date", "milestone", "project"];
const OPEN_STATUSES: TaskStatus[] = ["todo", "in_progress"];

/** Changes only what's given; `clear` empties a field. */
async function updateTaskTool(args: Args) {
  const task = await existingTask(requiredId(args, "task_id"));
  const clear = clearArg(args, CLEARABLE);
  const title = titleArg(args);
  const dueDate = dateArg(args, "due_date");
  const projectId = idArg(args, "project_id");
  const milestoneId = idArg(args, "milestone_id");
  const status = textArg(args, "status") as TaskStatus | null;
  if (status !== null && !OPEN_STATUSES.includes(status)) {
    throw new Error("status must be todo or in_progress. Use complete_task to mark a task as done.");
  }
  notBoth(clear, { due_date: dueDate, milestone: milestoneId, project: projectId });

  const next: TaskInput = {
    project_id: clear.includes("project") ? null : (projectId ?? task.project_id),
    milestone_id: clear.includes("milestone") ? null : task.milestone_id,
    title: title ?? task.title,
    priority: priorityArg(args) ?? task.priority,
    due_date: clear.includes("due_date") ? null : (dueDate ?? task.due_date),
    status: status ?? task.status,
    mentions: task.mentions,
  };
  if (projectId !== null) await existingProject(projectId);
  // A milestone belongs to its project, so moving the task leaves the old one.
  if (next.project_id !== task.project_id) next.milestone_id = null;
  if (milestoneId !== null) {
    const milestone = await existingMilestone(milestoneId);
    if (milestone.project_id !== next.project_id) {
      throw new Error(`Milestone ${milestoneId} belongs to project ${milestone.project_id}. Give that project_id to move the task there.`);
    }
    next.milestone_id = milestoneId;
  }
  if (next.project_id === null && status === "in_progress") throw new Error("A General task (no project) can't be in progress.");
  let plannedFor = task.planned_for;
  if ((args.plan_for_today ?? null) !== null) plannedFor = flagArg(args, "plan_for_today") ? todayString() : null;

  const changes = [
    next.title !== task.title && "title",
    next.project_id !== task.project_id && "project",
    next.milestone_id !== task.milestone_id && "milestone",
    next.priority !== task.priority && "priority",
    next.due_date !== task.due_date && "due date",
    next.status !== task.status && "status",
    plannedFor !== task.planned_for && "day plan",
  ].filter((change) => change !== false);
  if (changes.length === 0) return { task: taskResult(task), note: "Nothing changed: the task already has these values." };
  const rows: RowRef[] = [{ table: "tasks", id: task.id }];
  notBeingEdited(rows);
  const alongside = milestoneRows([task.milestone_id, next.milestone_id]);
  const before = await rowStamps([...rows, ...alongside]);
  const undo = await editTask(task, next, plannedFor);
  await recordAiChange({
    message: `AI changed “${next.title}”: ${changes.join(", ")}`,
    rows,
    alongside,
    before,
    undo,
    blocked: async () => {
      const gone = await projectGone(task.project_id)();
      if (gone || task.milestone_id === null) return gone;
      return (await getMilestones()).some((m) => m.id === task.milestone_id) ? null : "The milestone it was on was deleted since then.";
    },
  });
  return { task: taskResult(await existingTask(task.id)), changed: changes };
}

async function completeTask(args: Args) {
  const id = requiredId(args, "task_id");
  const task = await existingTask(id);
  if (task.is_done) return { task_id: id, title: task.title, note: "It was already done." };
  const rows: RowRef[] = [{ table: "tasks", id }];
  notBeingEdited(rows);
  const alongside = milestoneRows([task.milestone_id]);
  const before = await rowStamps([...rows, ...alongside]);
  const undo = await setTaskDone(id, true);
  await recordAiChange({ message: `AI marked “${task.title}” as done`, rows, alongside, before, undo });
  const milestone =
    task.milestone_id === null ? undefined : (await getMilestones(task.project_id!)).find((m) => m.id === task.milestone_id);
  return { task_id: id, title: task.title, done: true, ...(milestone?.is_done && { milestone_reached: milestone.title }) };
}

async function addInboxIdea(args: Args) {
  const id = await addInboxItem(requiredText(args, "text"));
  await recordAiChange({
    message: "AI added an idea to the Inbox",
    rows: [{ table: "inbox_items", id }],
    undo: async () => void (await deleteInboxItem(id)),
  });
  return { added_idea_id: id };
}

/** Stashed ideas are left out, as on the Inbox page. */
async function listInbox(args: Args) {
  const { shown, more } = cut(await getInboxItems(), limitArg(args));
  return { ...more, ideas: shown.map((item) => ({ id: item.id, text: item.text, added_on: localDay(item.created_at) })) };
}

/** Makes a task from an idea and takes the idea out of the Inbox, as one change. */
async function inboxToTask(args: Args) {
  const ideaId = requiredId(args, "idea_id");
  const idea = await existingIdea(ideaId);
  const title = titleArg(args) ?? oneLine(idea.text);
  if (title.length > MAX_TITLE) throw new Error(`The idea is too long for a title (${title.length} characters). Give a title of at most ${MAX_TITLE}.`);
  const { input, plannedFor } = newTask(args, title, await getProjects(), await getMilestones());

  const ideaRow: RowRef = { table: "inbox_items", id: ideaId };
  const alongside = milestoneRows([input.milestone_id]);
  const before = await rowStamps([ideaRow, ...alongside]);
  const restoreMilestones = await rememberMilestoneDates([input.milestone_id]);
  const id = await addTask(input, plannedFor);
  let restoreIdea: () => Promise<void>;
  try {
    restoreIdea = await deleteInboxItem(ideaId);
  } catch (e) {
    await deleteTask(id);
    await restoreMilestones();
    throw e;
  }
  await recordAiChange({
    message: `AI turned an Inbox idea into the task “${input.title}”`,
    rows: [{ table: "tasks", id }, ideaRow],
    alongside,
    before,
    // The idea first: if that fails, the task is still there.
    undo: async () => {
      await restoreIdea();
      await deleteTask(id);
      await restoreMilestones();
    },
  });
  return { added_task_id: id, title: input.title, project_id: input.project_id, milestone_id: input.milestone_id };
}

async function createMilestone(args: Args) {
  const projectId = requiredId(args, "project_id");
  const title = requiredTitle(args);
  const description = textArg(args, "description") ?? "";
  const startDate = dateArg(args, "start_date");
  const dueDate = dateArg(args, "due_date");
  if (startDate && dueDate && dueDate < startDate) throw new Error("due_date can't be before start_date.");
  const project = await existingProject(projectId);
  const id = await addMilestone({ project_id: projectId, title, description, start_date: startDate, due_date: dueDate });
  await recordAiChange({
    message: `AI added the milestone “${title}” to ${project.name}`,
    rows: [{ table: "milestones", id }],
    undo: () => deleteMilestone(id),
    blocked: async () => ((await milestoneTaskIds(id)).length > 0 ? "The milestone has tasks now. Delete it in its project if you don't want it." : null),
  });
  return { added_milestone_id: id, project_id: projectId };
}

/** Changes only what's given; `clear` empties a field. */
async function updateMilestoneTool(args: Args) {
  const milestone = await existingMilestone(requiredId(args, "milestone_id"));
  const clear = clearArg(args, ["description", "start_date", "due_date"]);
  const title = titleArg(args);
  const description = textArg(args, "description");
  const startDate = dateArg(args, "start_date");
  const dueDate = dateArg(args, "due_date");
  notBoth(clear, { description, start_date: startDate, due_date: dueDate });

  const next: MilestoneInput = {
    project_id: milestone.project_id,
    title: title ?? milestone.title,
    description: clear.includes("description") ? "" : (description ?? milestone.description),
    start_date: clear.includes("start_date") ? null : (startDate ?? milestone.start_date),
    due_date: clear.includes("due_date") ? null : (dueDate ?? milestone.due_date),
  };
  if (next.start_date && next.due_date && next.due_date < next.start_date) {
    throw new Error(`due_date (${next.due_date}) can't be before start_date (${next.start_date}). Change or clear the other one too.`);
  }
  const changes = [
    next.title !== milestone.title && "title",
    next.description !== milestone.description && "description",
    next.start_date !== milestone.start_date && "start date",
    next.due_date !== milestone.due_date && "due date",
  ].filter((change) => change !== false);
  const result = { id: milestone.id, ...next, done: milestone.is_done };
  if (changes.length === 0) return { milestone: result, note: "Nothing changed: the milestone already has these values." };
  const rows: RowRef[] = [{ table: "milestones", id: milestone.id }];
  notBeingEdited(rows);
  const before = await rowStamps(rows);
  await updateMilestone(milestone.id, next);
  await recordAiChange({
    message: `AI changed the milestone “${next.title}”: ${changes.join(", ")}`,
    rows,
    before,
    undo: () => updateMilestone(milestone.id, milestone),
  });
  return { milestone: result, changed: changes };
}

/** Only when none of its tasks is open: the AI has to finish those one by one, so none is ticked off unnoticed. */
async function completeMilestone(args: Args) {
  const milestone = await existingMilestone(requiredId(args, "milestone_id"));
  const { id, title } = milestone;
  if (milestone.is_done) return { milestone_id: id, title, note: "It was already done." };
  const open = (await getTasks(milestone.project_id)).filter((t) => t.milestone_id === id && !t.is_done);
  if (open.length > 0) {
    throw new Error(`“${title}” still has ${open.length} open task(s). It completes by itself when they are done (complete_task) or moved.`);
  }
  const rows: RowRef[] = [{ table: "milestones", id }];
  const before = await rowStamps(rows);
  const undo = await setMilestoneDone(id, true);
  await recordAiChange({ message: `AI marked the milestone “${title}” as done`, rows, before, undo });
  return { milestone_id: id, title, done: true };
}

function categoryNamed(name: string, categories: Category[]): Category {
  const category = categories.find((c) => sameName(c.name, name));
  if (!category) throw new Error(`There is no category called ${name}. Use one of: ${categories.map((c) => c.name).join(", ")}.`);
  return category;
}

/**
 * A project in a category for clients needs its client, as in the project form. The AI never sees the Network, so it
 * passes the name the user said, and a wrong one isn't answered with the right ones. `current`: the client it has.
 */
async function clientIdFor(category: Category, clientName: string | null, current: number | null = null): Promise<number | null> {
  if (!category.for_clients) {
    if (clientName !== null) throw new Error(`Projects in ${category.name} aren't for a client. Leave out client, or use another category.`);
    return null;
  }
  if (clientName === null) {
    if (current !== null) return current;
    throw new Error(`Projects in ${category.name} are for a client. Ask the user which one and give it as client.`);
  }
  const clients = (await getClients("client")).filter((c) => sameName(c.name, clientName));
  if (clients.length === 0) throw new Error(`There is no client called ${clientName}. Ask the user to check the name, or to add them in Network first.`);
  if (clients.length > 1) throw new Error(`There is more than one client called ${clientName}. Ask the user to do this in the app.`);
  return clients[0].id;
}

/** The preset color the fewest projects have. */
function leastUsedColor(projects: Project[]): string {
  const uses = (color: string) => projects.filter((p) => p.color.toLowerCase() === color).length;
  return PROJECT_COLORS.reduce((best, color) => (uses(color) < uses(best) ? color : best));
}

async function createProject(args: Args) {
  const name = requiredTitle(args, "name");
  const description = textArg(args, "description") ?? "";
  const deadline = dateArg(args, "deadline");
  const categoryName = textArg(args, "category");
  const clientName = textArg(args, "client");

  const categories = await getCategories();
  let category: Category;
  if (categoryName !== null) category = categoryNamed(categoryName, categories);
  else {
    // None asked for: one that fits whether there is a client, the usual one if it does.
    const usual = categories.find((c) => c.id === validCategoryId(settings.default_category_id, categories))!;
    const forClient = clientName !== null;
    category = usual.for_clients === forClient ? usual : (categories.find((c) => c.for_clients === forClient) ?? usual);
  }

  const id = await addProject({
    category_id: category.id,
    client_id: await clientIdFor(category, clientName),
    name,
    description,
    status: "active",
    deadline,
    color: leastUsedColor(await getProjects()),
    local_path: null,
  });
  await recordAiChange({
    message: `AI created the project “${name}”`,
    rows: [{ table: "projects", id }],
    undo: () => deleteProject(id),
    blocked: async () =>
      (await projectHasContent(id)) ? "The project isn't empty any more. Undo what AI added to it first, or delete it on its page." : null,
  });
  return { added_project_id: id, name, category: category.name, deadline };
}

/** Changes only what's given; `clear` empties a field. */
async function updateProjectTool(args: Args) {
  const project = await existingProject(requiredId(args, "project_id"));
  const clear = clearArg(args, ["description", "deadline"]);
  const name = titleArg(args, "name");
  const description = textArg(args, "description");
  const deadline = dateArg(args, "deadline");
  const status = textArg(args, "status") as ProjectStatus | null;
  const categoryName = textArg(args, "category");
  const clientName = textArg(args, "client");
  if (status !== null && !PROJECT_STATUSES.includes(status)) throw new Error(`status must be one of: ${PROJECT_STATUSES.join(", ")}.`);
  notBoth(clear, { description, deadline });

  const next: ProjectInput = {
    category_id: project.category_id,
    client_id: project.client_id,
    name: name ?? project.name,
    description: clear.includes("description") ? "" : (description ?? project.description),
    status: status ?? project.status,
    deadline: clear.includes("deadline") ? null : (deadline ?? project.deadline),
    color: project.color,
    local_path: project.local_path,
  };
  if (categoryName !== null || clientName !== null) {
    const categories = await getCategories();
    const category = categoryName === null ? categories.find((c) => c.id === project.category_id)! : categoryNamed(categoryName, categories);
    next.category_id = category.id;
    next.client_id = await clientIdFor(category, clientName, project.client_id);
  }

  const changes = [
    next.name !== project.name && "name",
    next.description !== project.description && "description",
    next.status !== project.status && "status",
    next.deadline !== project.deadline && "deadline",
    next.category_id !== project.category_id && "category",
    next.client_id !== project.client_id && "client",
  ].filter((change) => change !== false);
  const result = async () => {
    const p = await existingProject(project.id);
    return { id: p.id, name: p.name, description: p.description, status: p.status, category: p.category_name, deadline: p.deadline };
  };
  if (changes.length === 0) return { project: await result(), note: "Nothing changed: the project already has these values." };
  const rows: RowRef[] = [{ table: "projects", id: project.id }];
  notBeingEdited(rows);
  const before = await rowStamps(rows);
  await updateProject(project.id, next);
  await recordAiChange({
    message: `AI changed the project “${next.name}”: ${changes.join(", ")}`,
    rows,
    before,
    // The folder as it is now: picking another one doesn't count as an edit (updated_at stays).
    undo: async () => updateProject(project.id, { ...project, local_path: (await existingProject(project.id)).local_path }),
    blocked: async () => {
      if (!(await getCategories()).some((c) => c.id === project.category_id)) return "The category it was in was deleted since then.";
      const clientGone = project.client_id !== null && !(await getClients()).some((c) => c.id === project.client_id);
      return clientGone ? "The client it was for was deleted since then." : null;
    },
  });
  return { project: await result(), changed: changes };
}

/** What a note is called here: its title, else its first line, up to MAX_TITLE characters. */
function noteName(note: Pick<Note, "title" | "content">): string {
  const name = oneLine(note.title.trim() || (note.content.split("\n").find((line) => line.trim()) ?? "").trim());
  return name.slice(0, MAX_TITLE).trim();
}

const noteResult = (note: Note) => ({ id: note.id, name: noteName(note) });

/** The most note text in one result, in characters: more would fill an AI's memory of the conversation. */
const MAX_NOTE_TEXT = 50_000;

/** A project's notes, or one note (`note_id`), in parts when it's too long for one result. */
async function listNotes(args: Args) {
  const noteId = idArg(args, "note_id");
  const projectId = idArg(args, "project_id");
  const part = idArg(args, "part");
  if (noteId !== null) {
    const note = await existingNote(noteId);
    if (projectId !== null && note.project_id !== projectId) throw new Error(`Note ${noteId} is in another project (${note.project_id}).`);
    const parts = Math.max(1, Math.ceil(note.content.length / MAX_NOTE_TEXT));
    const shown = part ?? 1;
    if (shown < 1 || shown > parts) throw new Error(`part must be from 1 to ${parts}.`);
    const content = note.content.slice((shown - 1) * MAX_NOTE_TEXT, shown * MAX_NOTE_TEXT);
    return { note: { ...noteResult(note), content, ...(parts > 1 && { part: shown, parts }) } };
  }
  if (part !== null) throw new Error("part needs a note_id.");
  const project = await existingProject(requiredId(args, "project_id"));
  let left = MAX_NOTE_TEXT;
  const notes = (await getNotes({ type: "project", id: project.id })).map((note) => {
    if (note.content.length > left) return { ...noteResult(note), length: note.content.length, not_shown: "Read it with note_id" };
    left -= note.content.length;
    return { ...noteResult(note), content: note.content };
  });
  return { project: { id: project.id, name: project.name }, notes };
}

async function listLinks(args: Args) {
  const project = await existingProject(requiredId(args, "project_id"));
  const links = await getProjectLinks(project.id);
  return { project: { id: project.id, name: project.name }, links: links.map(linkResult) };
}

const FOLDER_TITLE = "Folder on the user's computer";
/** C:\work or \\server\share anywhere in a text. Not the "s:/" of https://. */
const HAS_PATH = /(^|[^a-z])[a-z]:[\\/]|\\\\[^\s\\]/i;

/** A link's title as the AI sees it: folder paths are never shared, and people use them as titles too. */
const linkTitle = (title: string) => (HAS_PATH.test(title) ? FOLDER_TITLE : title);

/** A link can also be a folder on this computer: its path isn't shared either. */
const linkResult = ({ id, title, url, type }: ProjectLink) => ({
  id,
  title: linkTitle(title),
  type,
  ...(isLocalPath(url) || !isWebAddress(url) ? { folder: "On the user's computer, path not shared" } : { url }),
});

const isWebAddress = (url: string) => /^https?:\/\//i.test(normalizeUrl(url));

/** Web addresses only: clicking a link opens it, so a path or another scheme from an AI could start a program. */
function urlArg(args: Args): string | null {
  const value = textArg(args, "url");
  if (value === null) return null;
  if (isLocalPath(value) || !isWebAddress(value) || linkError(value)) throw new Error("url must be a web address, like https://example.com/page.");
  return normalizeUrl(value);
}

function linkTypeArg(args: Args): LinkType | null {
  const value = textArg(args, "type");
  if (value !== null && !LINK_TYPES.includes(value as LinkType)) throw new Error(`type must be one of: ${LINK_TYPES.join(", ")}.`);
  return value as LinkType | null;
}

/** The type for an address when the AI gives none. */
function linkTypeOf(url: string): LinkType {
  const { hostname } = new URL(url);
  const at = (domain: string) => hostname === domain || hostname.endsWith(`.${domain}`);
  if (at("github.com")) return "github";
  if (at("figma.com")) return "figma";
  if (at("drive.google.com")) return "drive";
  if (at("docs.google.com")) return "docs";
  return "website";
}

async function existingLink(id: number): Promise<ProjectLink> {
  const link = await getProjectLink(id);
  if (!link) throw new Error(`There is no link with id ${id}. Use list_links to find it.`);
  return link;
}

async function addLinkTool(args: Args) {
  const project = await existingProject(requiredId(args, "project_id"));
  const title = requiredTitle(args);
  const url = urlArg(args);
  if (url === null) throw new Error("url is required.");
  const id = await addProjectLink({ project_id: project.id, title, url, type: linkTypeArg(args) ?? linkTypeOf(url) });
  await recordAiChange({
    message: `AI added the link “${title}” to ${project.name}`,
    rows: [{ table: "project_links", id }],
    undo: async () => void (await deleteProjectLink(id)),
  });
  return { link: linkResult(await existingLink(id)) };
}

/** Changes only what's given. */
async function updateLinkTool(args: Args) {
  const link = await existingLink(requiredId(args, "link_id"));
  const title = titleArg(args);
  const next: ProjectLinkInput = {
    project_id: link.project_id,
    title: title ?? link.title,
    url: urlArg(args) ?? link.url,
    type: linkTypeArg(args) ?? link.type,
  };
  const changes = [next.title !== link.title && "title", next.url !== link.url && "address", next.type !== link.type && "type"].filter(
    (change) => change !== false
  );
  if (changes.length === 0) return { link: linkResult(link), note: "Nothing changed: the link already has these values." };
  const rows: RowRef[] = [{ table: "project_links", id: link.id }];
  notBeingEdited(rows);
  const before = await rowStamps(rows);
  await updateProjectLink(link.id, next);
  await recordAiChange({
    message: `AI changed the link “${next.title}”: ${changes.join(", ")}`,
    rows,
    before,
    undo: () => updateProjectLink(link.id, link),
  });
  return { link: linkResult(await existingLink(link.id)), changed: changes };
}

/** A person's note reads as not there. */
async function existingNote(id: number): Promise<Note> {
  const note = await getProjectNote(id);
  if (!note) throw new Error(`There is no project note with id ${id}. Use list_notes to find it.`);
  return note;
}

async function addNoteTool(args: Args) {
  const project = await existingProject(requiredId(args, "project_id"));
  const title = titleArg(args) ?? "";
  const content = textArg(args, "content") ?? "";
  if (!title && !content) throw new Error("Give a title, content or both.");
  const id = await addNote({ type: "project", id: project.id }, { title, content, color: null });
  await recordAiChange({
    message: `AI added a note to ${project.name}`,
    rows: [{ table: "notes", id }],
    undo: async () => void (await deleteNote(id)),
  });
  return { added_note_id: id, name: noteName({ title, content }) };
}

/** Changes only what's given; `clear` empties a field. */
async function updateNoteTool(args: Args) {
  const note = await existingNote(requiredId(args, "note_id"));
  const clear = clearArg(args, ["title", "content"]);
  const title = titleArg(args);
  const content = textArg(args, "content");
  notBoth(clear, { title, content });
  const next: NoteInput = {
    title: clear.includes("title") ? "" : (title ?? note.title),
    content: clear.includes("content") ? "" : (content ?? note.content),
    color: note.color,
  };
  if (!next.title && !next.content.trim()) throw new Error("A note needs a title or content.");
  if (next.title === note.title && next.content === note.content) {
    return { note: noteResult(note), unchanged: "Nothing changed: the note already has these values." };
  }
  const rows: RowRef[] = [{ table: "notes", id: note.id }];
  notBeingEdited(rows);
  const before = await rowStamps(rows);
  await updateNote(note.id, next);
  await recordAiChange({ message: `AI changed the note “${noteName(next)}”`, rows, before, undo: () => updateNote(note.id, note) });
  return { note: noteResult(await existingNote(note.id)) };
}

// ----- Deleting: one thing per call, and the AI has to name it, so a wrong id can't take the wrong one. -----

function checkName(args: Args, name: string, actual: string) {
  if (oneLine(requiredText(args, name)) !== oneLine(actual.trim())) {
    throw new Error(`Nothing was deleted: the one with this id has another ${name}. Look it up again and give its exact ${name}.`);
  }
}

/** For Undo: something can't go back into a project that was deleted since. */
const projectGone = (id: number | null) => async () =>
  id !== null && !(await getProject(id)) ? "Its project was deleted since then." : null;

async function deleteTaskTool(args: Args) {
  const task = await existingTask(requiredId(args, "task_id"));
  checkName(args, "title", task.title);
  const rows: RowRef[] = [{ table: "tasks", id: task.id }];
  notBeingEdited(rows);
  const alongside = milestoneRows([task.milestone_id]);
  const before = await rowStamps([...rows, ...alongside]);
  const undo = await deleteTask(task.id);
  await recordAiChange({ deleted: true, message: `AI deleted the task “${task.title}”`, rows, alongside, before, undo, blocked: projectGone(task.project_id) });
  return { deleted: true, title: task.title };
}

async function deleteIdea(args: Args) {
  const id = requiredId(args, "idea_id");
  const idea = await existingIdea(id);
  checkName(args, "text", idea.text);
  const rows: RowRef[] = [{ table: "inbox_items", id }];
  const before = await rowStamps(rows);
  const undo = await deleteInboxItem(id);
  await recordAiChange({ deleted: true, message: `AI deleted the idea “${oneLine(idea.text)}”`, rows, before, undo });
  return { deleted: true };
}

async function deleteNoteTool(args: Args) {
  const note = await existingNote(requiredId(args, "note_id"));
  checkName(args, "name", noteName(note));
  const rows: RowRef[] = [{ table: "notes", id: note.id }];
  notBeingEdited(rows);
  const before = await rowStamps(rows);
  const undo = await deleteNote(note.id);
  await recordAiChange({ deleted: true, message: `AI deleted the note “${noteName(note)}”`, rows, before, undo, blocked: projectGone(note.project_id) });
  return { deleted: true };
}

async function deleteLinkTool(args: Args) {
  const link = await existingLink(requiredId(args, "link_id"));
  checkName(args, "title", linkTitle(link.title));
  const rows: RowRef[] = [{ table: "project_links", id: link.id }];
  notBeingEdited(rows);
  const before = await rowStamps(rows);
  const undo = await deleteProjectLink(link.id);
  await recordAiChange({ deleted: true, message: `AI deleted the link “${link.title}”`, rows, before, undo, blocked: projectGone(link.project_id) });
  return { deleted: true, title: linkTitle(link.title) };
}

async function deleteMilestoneTool(args: Args) {
  const milestone = await existingMilestone(requiredId(args, "milestone_id"));
  checkName(args, "title", milestone.title);
  const rows: RowRef[] = [{ table: "milestones", id: milestone.id }];
  const alongside: RowRef[] = (await milestoneTaskIds(milestone.id)).map((id) => ({ table: "tasks", id }));
  notBeingEdited([...rows, ...alongside]);
  const before = await rowStamps([...rows, ...alongside]);
  const undo = await deleteMilestoneWithUndo(milestone.id);
  await recordAiChange({
    deleted: true,
    message: `AI deleted the milestone “${milestone.title}” from ${milestone.project_name}`,
    rows,
    alongside,
    before,
    undo,
    blocked: projectGone(milestone.project_id),
  });
  return { deleted: true, title: milestone.title, tasks_kept: alongside.length };
}

/** When the last backup before deleting a project was started. */
let backedUpAt = "";
const BACKUP_REUSE_MS = 60 * 60_000;

/**
 * Recent AI changes, with its Undo, is gone once the app closes, so there is a backup too. The last one will do when
 * nothing in the project changed since: a backup for each of several projects would push older ones out of the folder.
 */
async function backupBeforeDeleting(rows: Record<string, unknown>[]) {
  const recent = Date.now() - Date.parse(backedUpAt) < BACKUP_REUSE_MS;
  if (recent && rows.every((row) => String(row.updated_at) < backedUpAt)) return;
  const startedAt = new Date().toISOString();
  try {
    await backupNow();
  } catch (e) {
    // The reason can have a folder in it: for the user, not the AI.
    toast.error("An AI app tried to delete a project. The backup before it didn't work, so nothing was deleted", e);
    throw new Error("Nothing was deleted: MilestoneSpace makes a backup first, and that didn't work. The user can see why in the app.");
  }
  backedUpAt = startedAt;
}

async function deleteProjectTool(args: Args) {
  const project = await existingProject(requiredId(args, "project_id"));
  checkName(args, "name", project.name);
  const rows: RowRef[] = [{ table: "projects", id: project.id }];
  const ofProject = async () => {
    const copy = await copyProject(project.id);
    const alongside: RowRef[] = (["milestones", "tasks", "notes", "project_links"] as const).flatMap((table) =>
      copy[table].map((row) => ({ table, id: row.id as number }))
    );
    notBeingEdited([...rows, ...alongside]);
    return { copy, alongside, all: Object.values(copy).flat() };
  };
  await backupBeforeDeleting((await ofProject()).all);
  // Copied again: the user may have changed something during the backup.
  const { copy, alongside } = await ofProject();
  const before = await rowStamps([...rows, ...alongside]);
  await deleteProject(project.id);
  await recordAiChange({ deleted: true, message: `AI deleted the project “${project.name}”`, rows, alongside, before, undo: () => restoreProject(copy) });
  return { deleted: true, name: project.name };
}

/** The same names as TOOLS in mcp.rs (a test there compares them). */
const TOOLS: Record<string, (args: Args) => Promise<unknown>> = {
  list_projects: listProjects,
  list_tasks: listTasks,
  list_categories: listCategories,
  list_inbox: listInbox,
  list_notes: listNotes,
  list_links: listLinks,
  add_task: addTaskTool,
  add_tasks: addTasksTool,
  update_task: updateTaskTool,
  complete_task: completeTask,
  add_inbox_idea: addInboxIdea,
  inbox_to_task: inboxToTask,
  create_milestone: createMilestone,
  update_milestone: updateMilestoneTool,
  complete_milestone: completeMilestone,
  create_project: createProject,
  update_project: updateProjectTool,
  add_note: addNoteTool,
  update_note: updateNoteTool,
  add_link: addLinkTool,
  update_link: updateLinkTool,
  delete_task: deleteTaskTool,
  delete_idea: deleteIdea,
  delete_note: deleteNoteTool,
  delete_link: deleteLinkTool,
  delete_milestone: deleteMilestoneTool,
  delete_project: deleteProjectTool,
};

async function answer({ id, tool, args, expires_at }: AiRequest) {
  // Waited too long behind others: the AI may have tried again already, so doing it now could make it twice.
  if (Date.now() >= expires_at) return;
  let reply: { ok: string } | { error: string };
  try {
    if (!Object.hasOwn(TOOLS, tool)) throw new Error(`There is no tool called ${tool}.`);
    reply = { ok: JSON.stringify(await TOOLS[tool](args)) };
  } catch (e) {
    reply = { error: errorText(e) };
  }
  await invoke("ai_respond", { id, reply });
}

/** Answers AI apps' requests, one at a time (they often send several at once). Main window only; returns the cleanup. */
export function answerAiRequests() {
  const unlisten = listen<AiRequest>("ai-request", ({ payload }) => {
    inTurn(() => answer(payload)).catch((e) => console.error("AI request:", e));
  });
  return () => {
    unlisten.then((stop) => stop());
  };
}
