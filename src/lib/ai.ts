/**
 * The tools AI apps can use (Settings › AI access). An AI app starts the MCP helper (src-tauri/src/mcp.rs), which
 * passes each call to the running app; Rust checks the AI access setting (ai.rs) and sends it here as "ai-request".
 * Only the main window answers. Everything goes through db.ts, so the app's own rules apply (milestones follow their
 * tasks, completion dates...). Changes show a toast with Undo.
 *
 * Tool names and arguments are declared in mcp.rs: keep both the same. Values come from an AI, so check them here.
 * Results leave out people (names, emails, phones), notes, links and folders: they go to the AI's provider.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { toDateString, todayString } from "./dates";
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
  getMilestones,
  getProject,
  getProjects,
  getTasks,
  setTaskDone,
  updateMilestone,
} from "./db";
import { notifyInboxChanged } from "./inbox.svelte";
import { notifyDataChanged } from "./quickadd.svelte";
import { settings } from "./settings.svelte";
import { errorText, toast } from "./toast.svelte";
import { PRIORITIES, PROJECT_COLORS, byTodayOrder, inShownProject, validCategoryId } from "./types";
import type { MilestoneInput, Priority, Project, Task, TaskInput, TaskStatus } from "./types";

type Args = Record<string, unknown>;

interface AiRequest {
  id: number;
  tool: string;
  args: Args;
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

const TASK_VIEWS = ["today", "overdue", "general"];

async function listTasks(args: Args) {
  const view = textArg(args, "view");
  const projectId = idArg(args, "project_id");
  const withDone = flagArg(args, "include_done");
  if (view !== null && !TASK_VIEWS.includes(view)) throw new Error(`view must be one of: ${TASK_VIEWS.join(", ")}.`);
  if (view === null && projectId === null) throw new Error("Give a view (today, overdue or general) or a project_id.");

  const project = projectId === null ? null : await existingProject(projectId);
  const today = todayString();
  let tasks = (await getTasks(projectId ?? undefined)).filter((t) => withDone || !t.is_done);
  if (view === "general") tasks = tasks.filter((t) => t.project_id === null);
  if (view === "today" || view === "overdue") {
    // As on the Today page: a completed project's tasks no longer count as due.
    const open = new Set((await getProjects()).filter((p) => p.status !== "completed").map((p) => p.id));
    const due = (t: Task) => t.due_date !== null && inShownProject(t, open);
    tasks =
      view === "today"
        ? tasks.filter((t) => t.planned_for === today || (due(t) && t.due_date === today)).sort(byTodayOrder)
        : tasks.filter((t) => due(t) && t.due_date! < today);
  }
  return {
    today,
    tasks: tasks.map(taskResult),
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

async function addTaskTool(args: Args) {
  const title = oneLine(requiredText(args, "title"));
  let projectId = idArg(args, "project_id");
  const milestoneId = idArg(args, "milestone_id");
  const priority = priorityArg(args) ?? settings.default_priority;
  const dueDate = dateArg(args, "due_date");
  const planned = flagArg(args, "plan_for_today");
  if (projectId !== null) await existingProject(projectId);
  if (milestoneId !== null) {
    const milestone = await existingMilestone(milestoneId);
    projectId ??= milestone.project_id;
    if (milestone.project_id !== projectId) throw new Error(`Milestone ${milestoneId} belongs to another project (${milestone.project_id}).`);
  }
  const id = await addTask(
    { project_id: projectId, milestone_id: milestoneId, title, priority, due_date: dueDate, status: "todo" },
    planned ? todayString() : null
  );
  changed(`AI added the task “${title}”`, () => deleteTask(id));
  return { added_task_id: id, project_id: projectId, milestone_id: milestoneId };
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
  const undo = await editTask(task, next, plannedFor);
  changed(`AI changed “${next.title}”: ${changes.join(", ")}`, undo);
  return { task: taskResult(await existingTask(task.id)), changed: changes };
}

async function completeTask(args: Args) {
  const id = requiredId(args, "task_id");
  const task = await existingTask(id);
  if (task.is_done) return { task_id: id, title: task.title, note: "It was already done." };
  const undo = await setTaskDone(id, true);
  changed(`AI marked “${task.title}” as done`, undo);
  const milestone =
    task.milestone_id === null ? undefined : (await getMilestones(task.project_id!)).find((m) => m.id === task.milestone_id);
  return { task_id: id, title: task.title, done: true, ...(milestone?.is_done && { milestone_reached: milestone.title }) };
}

async function addInboxIdea(args: Args) {
  const id = await addInboxItem(requiredText(args, "text"));
  await notifyInboxChanged();
  toast.undo("AI added an idea to the Inbox", async () => {
    await deleteInboxItem(id);
    await notifyInboxChanged();
  });
  return { added: true };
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
  changed(`AI added the milestone “${title}” to ${project.name}`, () => deleteMilestone(id));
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
  await updateMilestone(milestone.id, next);
  changed(`AI changed the milestone “${next.title}”: ${changes.join(", ")}`, () => updateMilestone(milestone.id, milestone));
  return { milestone: result, changed: changes };
}

/**
 * A project in a category for clients needs its client, as in the project form. The AI never sees the Network, so it
 * passes the name the user said, and a wrong one isn't answered with the right ones.
 */
async function createProject(args: Args) {
  const name = oneLine(requiredText(args, "name"));
  const description = textArg(args, "description") ?? "";
  const deadline = dateArg(args, "deadline");
  const categoryName = textArg(args, "category");
  const clientName = textArg(args, "client");

  const categories = await getCategories();
  const usual = categories.find((c) => c.id === validCategoryId(settings.default_category_id, categories));
  let category = categoryName === null ? usual : categories.find((c) => sameName(c.name, categoryName));
  if (!category) throw new Error(`There is no category called ${categoryName}. Use one of: ${categories.map((c) => c.name).join(", ")}.`);
  if (categoryName === null) {
    // None asked for: one that fits whether there is a client, the usual one if it does.
    const forClient = clientName !== null;
    if (category.for_clients !== forClient) category = categories.find((c) => c.for_clients === forClient) ?? category;
  }

  let clientId: number | null = null;
  if (category.for_clients) {
    if (clientName === null) throw new Error(`Projects in ${category.name} are for a client. Ask the user which one and give it as client.`);
    const clients = (await getClients("client")).filter((c) => sameName(c.name, clientName));
    if (clients.length === 0) throw new Error(`There is no client called ${clientName}. Ask the user to check the name, or to add them in Network first.`);
    if (clients.length > 1) throw new Error(`There is more than one client called ${clientName}. Ask the user to create this project in the app.`);
    clientId = clients[0].id;
  } else if (clientName !== null) {
    throw new Error(`Projects in ${category.name} aren't for a client. Leave out client, or use another category.`);
  }

  const id = await addProject({
    category_id: category.id,
    client_id: clientId,
    name,
    description,
    status: "active",
    deadline,
    color: PROJECT_COLORS[0],
    local_path: null,
  });
  changed(`AI created the project “${name}”`, () => deleteProject(id));
  return { added_project_id: id, name, category: category.name, deadline };
}

/** After a change: reloads the open page, and offers Undo. */
function changed(message: string, undo: () => Promise<unknown>) {
  notifyDataChanged();
  toast.undo(message, async () => {
    await undo();
    notifyDataChanged();
  });
}

const TOOLS: Record<string, (args: Args) => Promise<unknown>> = {
  list_projects: listProjects,
  list_tasks: listTasks,
  add_task: addTaskTool,
  update_task: updateTaskTool,
  complete_task: completeTask,
  add_inbox_idea: addInboxIdea,
  create_milestone: createMilestone,
  update_milestone: updateMilestoneTool,
  create_project: createProject,
};

async function answer({ id, tool, args }: AiRequest) {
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
  let queue = Promise.resolve();
  const unlisten = listen<AiRequest>("ai-request", ({ payload }) => {
    queue = queue.then(() => answer(payload)).catch((e) => console.error("AI request:", e));
  });
  return () => {
    unlisten.then((stop) => stop());
  };
}
