/**
 * The tools AI apps can use (Settings › AI access). An AI app starts the MCP helper (src-tauri/src/mcp.rs), which
 * passes each call to the running app; Rust checks the AI access setting (ai.rs) and sends it here as "ai-request".
 * Only the main window answers. Everything goes through db.ts, so the app's own rules apply (milestones follow their
 * tasks, completion dates...). Every change goes through recordAiChange() (aiActivity.svelte.ts): a toast, and Undo.
 *
 * Tool names and arguments are declared in mcp.rs: keep both the same. Values come from an AI, so check them here.
 * Results leave out people (names, emails, phones), notes, links and folders: they go to the AI's provider. Inbox
 * ideas are included (list_inbox), which Settings › AI access and the README say.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { inTurn, recordAiChange } from "./aiActivity.svelte";
import { dayFromToday, toDateString, todayString } from "./dates";
import {
  addInboxItem,
  addMilestone,
  addProject,
  addTask,
  deleteInboxItem,
  deleteMilestone,
  deleteProject,
  deleteTask,
  editTask,
  getCategories,
  getClients,
  getInboxItems,
  getMilestones,
  getProject,
  getProjects,
  getTasks,
  milestoneHasTasks,
  projectHasContent,
  rowStamps,
  setMilestoneDone,
  setTaskDone,
  updateMilestone,
  updateProject,
  type RowRef,
} from "./db";
import { settings } from "./settings.svelte";
import { errorText } from "./toast.svelte";
import { PRIORITIES, PROJECT_COLORS, PROJECT_STATUSES, byTodayOrder, inShownProject, validCategoryId } from "./types";
import type { Category, Milestone, MilestoneInput, Priority, Project, ProjectInput, ProjectStatus, Task, TaskInput, TaskStatus } from "./types";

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
  if (!task) throw new Error(`There is no task with id ${id}. Use list_tasks to find it.`);
  return task;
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

interface NewTask {
  input: TaskInput;
  plannedFor: string | null;
}

/** Checks a new task's arguments. `milestones` and `projects`: all of them, so a list of tasks reads them once. */
function newTask(args: Args, titleArg: string | null, projects: Project[], milestones: Milestone[]): NewTask {
  const title = titleArg ?? oneLine(requiredText(args, "title"));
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
  const id = await addTask(input, plannedFor);
  await recordAiChange({
    message: `AI added the task “${input.title}”`,
    rows: [{ table: "tasks", id }],
    alongside,
    before,
    undo: async () => void (await deleteTask(id)),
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
  const ids: number[] = [];
  const removeAll = async () => {
    for (const id of ids) await deleteTask(id);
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
  const title = textArg(args, "title");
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
    title: title === null ? task.title : oneLine(title),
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
  const alongside = milestoneRows([task.milestone_id, next.milestone_id]);
  const before = await rowStamps([...rows, ...alongside]);
  const undo = await editTask(task, next, plannedFor);
  await recordAiChange({ message: `AI changed “${next.title}”: ${changes.join(", ")}`, rows, alongside, before, undo });
  return { task: taskResult(await existingTask(task.id)), changed: changes };
}

async function completeTask(args: Args) {
  const id = requiredId(args, "task_id");
  const task = await existingTask(id);
  if (task.is_done) return { task_id: id, title: task.title, note: "It was already done." };
  const rows: RowRef[] = [{ table: "tasks", id }];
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
  const idea = (await getInboxItems()).find((item) => item.id === ideaId);
  if (!idea) throw new Error(`There is no idea with id ${ideaId} in the Inbox. Use list_inbox to find it.`);
  const { input, plannedFor } = newTask(args, oneLine(textArg(args, "title") ?? idea.text), await getProjects(), await getMilestones());

  const ideaRow: RowRef = { table: "inbox_items", id: ideaId };
  const alongside = milestoneRows([input.milestone_id]);
  const before = await rowStamps([ideaRow, ...alongside]);
  const id = await addTask(input, plannedFor);
  let restoreIdea: () => Promise<void>;
  try {
    restoreIdea = await deleteInboxItem(ideaId);
  } catch (e) {
    await deleteTask(id);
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
    },
  });
  return { added_task_id: id, title: input.title, project_id: input.project_id, milestone_id: input.milestone_id };
}

async function createMilestone(args: Args) {
  const projectId = requiredId(args, "project_id");
  const title = oneLine(requiredText(args, "title"));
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
    blocked: async () => ((await milestoneHasTasks(id)) ? "The milestone has tasks now. Delete it in its project if you don't want it." : null),
  });
  return { added_milestone_id: id, project_id: projectId };
}

/** Changes only what's given; `clear` empties a field. */
async function updateMilestoneTool(args: Args) {
  const milestone = await existingMilestone(requiredId(args, "milestone_id"));
  const clear = clearArg(args, ["description", "start_date", "due_date"]);
  const title = textArg(args, "title");
  const description = textArg(args, "description");
  const startDate = dateArg(args, "start_date");
  const dueDate = dateArg(args, "due_date");
  notBoth(clear, { description, start_date: startDate, due_date: dueDate });

  const next: MilestoneInput = {
    project_id: milestone.project_id,
    title: title === null ? milestone.title : oneLine(title),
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
  const name = oneLine(requiredText(args, "name"));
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
  const name = textArg(args, "name");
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
    name: name === null ? project.name : oneLine(name),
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
  const before = await rowStamps(rows);
  await updateProject(project.id, next);
  await recordAiChange({
    message: `AI changed the project “${next.name}”: ${changes.join(", ")}`,
    rows,
    before,
    // The folder as it is now: picking another one doesn't count as an edit (updated_at stays).
    undo: async () => updateProject(project.id, { ...project, local_path: (await existingProject(project.id)).local_path }),
  });
  return { project: await result(), changed: changes };
}

/** The same names as TOOLS in mcp.rs (a test there compares them). */
const TOOLS: Record<string, (args: Args) => Promise<unknown>> = {
  list_projects: listProjects,
  list_tasks: listTasks,
  list_categories: listCategories,
  list_inbox: listInbox,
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
