<script lang="ts">
  import { untrack } from "svelte";
  import { flip } from "svelte/animate";
  import { slide } from "svelte/transition";
  import { SvelteSet } from "svelte/reactivity";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { goto, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import DeadlineLabel from "$lib/components/DeadlineLabel.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import MilestoneForm from "$lib/components/MilestoneForm.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import NoteBoard from "$lib/components/NoteBoard.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import PriorityBadge from "$lib/components/PriorityBadge.svelte";
  import ProgressBar from "$lib/components/ProgressBar.svelte";
  import ProjectDetails from "$lib/components/ProjectDetails.svelte";
  import CategoryIcon from "$lib/components/CategoryIcon.svelte";
  import ProjectAvatar from "$lib/components/ProjectAvatar.svelte";
  import ProjectDot from "$lib/components/ProjectDot.svelte";
  import ProjectForm, { emptyProject } from "$lib/components/ProjectForm.svelte";
  import ProjectLinks from "$lib/components/ProjectLinks.svelte";
  import Skeleton from "$lib/components/Skeleton.svelte";
  import StashedTaskRow from "$lib/components/StashedTaskRow.svelte";
  import StashSection from "$lib/components/StashSection.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import Tabs from "$lib/components/Tabs.svelte";
  import TaskBoard from "$lib/components/TaskBoard.svelte";
  import TaskForm, { emptyTask } from "$lib/components/TaskForm.svelte";
  import TaskPeople from "$lib/components/TaskPeople.svelte";
  import TaskRow from "$lib/components/TaskRow.svelte";
  import {
    addMilestone,
    addTask,
    deleteMilestone,
    deleteProject,
    deleteTask,
    getCategories,
    getClients,
    getMilestones,
    getProject,
    getProjectLinks,
    getStashedTasks,
    getTasks,
    moveTaskOnBoard,
    setMilestoneDone,
    setProjectPinned,
    setTaskDone,
    setTaskStatus,
    setTasksMilestone,
    setTasksPlanned,
    stashTask,
    unstashTask,
    updateMilestone,
    updateProject,
    updateTask,
  } from "$lib/db";
  import { daysUntil, formatDate, formatLongDate, formatWeekdayDate, startText, todayString } from "$lib/dates";
  import { useEditing } from "$lib/editing.svelte";
  import { repoLink } from "$lib/links";
  import { ms } from "$lib/motion";
  import { peopleOnTasks } from "$lib/people";
  import { onDataChanged } from "$lib/quickadd.svelte";
  import { openFolder, openInTerminal, openInVsCode } from "$lib/system";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import {
    isClientCategory,
    PRIORITY_ORDER,
    validCategoryId,
    type Category,
    type Client,
    type Milestone,
    type MilestoneInput,
    type Project,
    type ProjectInput,
    type ProjectLink,
    type Task,
    type TaskInput,
    type TaskStatus,
  } from "$lib/types";

  let projectId = $derived(Number(page.params.id));

  let project = $state<Project | null>(null);
  let milestones = $state<Milestone[]>([]);
  let tasks = $state<Task[]>([]);
  /** Tasks parked in this project's stash: shown only in the Stash section of the Tasks tab. */
  let stashed = $state<Task[]>([]);
  /** Everyone on this project's tasks (not the stashed ones), most tasks first, for the header. */
  let people = $derived(peopleOnTasks(tasks));
  let clients = $state<Client[]>([]);
  let categories = $state<Category[]>([]);
  /** Its links (Notes & links tab), only for the header's repo button; ProjectLinks keeps them in step. */
  let links = $state<ProjectLink[]>([]);
  let repo = $derived(repoLink(links));
  let loaded = $state(false);

  async function load(id: number) {
    const [p, m, t, st, l] = await Promise.all([
      getProject(id),
      getMilestones(id),
      getTasks(id),
      getStashedTasks(id),
      getProjectLinks(id),
    ]);
    if (id !== project?.id) {
      // Another project: its own tab and view, and no filter carried over.
      tab = readTab(id);
      taskView = readTaskView(id);
      milestoneFilter = "all";
      stashOpen = false;
      openMilestones.clear();
      newTaskText = "";
    }
    project = p;
    milestones = m;
    tasks = t;
    stashed = st;
    links = l;
    loaded = true;
  }

  const reload = () => load(projectId);

  $effect(() => {
    const id = projectId;
    untrack(() => load(id));
  });

  onDataChanged(reload);

  let doneTasks = $derived(tasks.filter((t) => t.is_done).length);
  let openTasks = $derived(tasks.length - doneTasks);

  // ----- Tabs: in the address (?tab=tasks, so links can open one and Back returns to it),
  // and remembered per project (a display preference, so localStorage). -----
  type Tab = "overview" | "tasks" | "milestones" | "info";
  const TABS: Tab[] = ["overview", "tasks", "milestones", "info"];
  let tab = $state<Tab>("overview");

  const tabKey = (id: number) => `milestonespace.projectTab.${id}`;
  const isTab = (value: unknown): value is Tab => TABS.includes(value as Tab);

  function readTab(id: number): Tab {
    const fromUrl = page.url.searchParams.get("tab");
    if (isTab(fromUrl)) return fromUrl;
    try {
      const stored = localStorage.getItem(tabKey(id));
      if (isTab(stored)) return stored;
    } catch {
      // Not remembered: start on the overview.
    }
    return "overview";
  }

  // A link to another tab of the open project (e.g. a task clicked in the Today widget) switches to it.
  $effect(() => {
    const fromUrl = page.url.searchParams.get("tab");
    if (isTab(fromUrl) && untrack(() => tab) !== fromUrl) tab = fromUrl;
  });

  function setTab(next: Tab) {
    tab = next;
    try {
      localStorage.setItem(tabKey(projectId), next);
    } catch {
      // Still shown until the page is left.
    }
    const url = new URL(page.url);
    url.searchParams.set("tab", next);
    replaceState(url, {});
  }

  // ----- Overview: Up next is every open task, dated or not, most pressing first -----

  const UP_NEXT_LIMIT = 5;

  /** Overdue, then in progress, then planned for today, then other dated tasks, then the undated ones. */
  function urgency(t: Task, today: string): number {
    if (t.due_date && t.due_date < today) return 0;
    if (t.status === "in_progress") return 1;
    if (t.planned_for === today) return 2;
    return t.due_date ? 3 : 4;
  }

  /** Up next's order (also the milestone picker's): urgency, then date, priority, id. */
  function byUpNext(today: string) {
    return (a: Task, b: Task) =>
      urgency(a, today) - urgency(b, today) ||
      (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
      PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
      a.id - b.id;
  }

  let upNext = $derived(tasks.filter((t) => !t.is_done).sort(byUpNext(todayString())));

  /** Checking a task in Up next makes it disappear, so it comes with Undo. */
  async function completeUpNext(t: Task) {
    const { id, status } = t;
    await setTaskDone(id, true);
    await reload();
    toast.undo("Task completed", async () => {
      await setTaskStatus(id, status);
      await reload();
    });
  }

  /** The one-line add field (Up next, or the starter card while the project has no tasks). */
  let newTaskText = $state("");

  async function addQuickTask(event: SubmitEvent) {
    event.preventDefault();
    if (!newTaskText.trim()) return;
    await addTask(emptyTask(projectId, { title: newTaskText }));
    newTaskText = "";
    await reload();
  }

  /** A project with nothing in it yet gets the starter card instead of empty tiles. */
  let isEmpty = $derived(tasks.length === 0 && stashed.length === 0);

  /** The starter card's optional steps, each ticked once it's set. */
  let starterSteps = $derived([
    {
      icon: "flag" as const,
      title: "Split it into milestones",
      hint: "Steps with their own date and tasks. Good for bigger projects.",
      done: milestones.length > 0,
      go: openNewMilestone,
    },
    {
      icon: "calendar" as const,
      title: "Set a deadline",
      hint: "Today shows it as it gets close.",
      done: !!project?.deadline,
      go: openProjectEdit,
    },
    {
      icon: "folder" as const,
      title: "Link its folder",
      hint: "Open it in Explorer or VS Code from here.",
      done: !!project?.local_path,
      go: openProjectEdit,
    },
  ]);

  /** Focuses the starter card's add field when it appears. */
  const focusOnMount = (el: HTMLElement) => el.focus();

  /** Milestones opened on the Milestones tab to show their tasks. */
  const openMilestones = new SvelteSet<number>();

  function toggleMilestoneOpen(id: number) {
    if (openMilestones.has(id)) openMilestones.delete(id);
    else openMilestones.add(id);
  }

  /** A click anywhere on a milestone card opens it, except on its buttons and its task list. */
  function onMilestoneCardClick(e: MouseEvent, id: number) {
    if ((e.target as HTMLElement).closest("button, a, input, [data-milestone-tasks]")) return;
    toggleMilestoneOpen(id);
  }

  function milestoneProgress(milestoneId: number) {
    const linked = tasks.filter((t) => t.milestone_id === milestoneId);
    return { done: linked.filter((t) => t.is_done).length, total: linked.length };
  }

  // ----- Add tasks to a milestone: pick from the project's tasks with no milestone, or make a new one -----

  type AddMode = "pick" | "new";
  const ADD_MODES: { value: AddMode; label: string; icon: "flag" | "plus" }[] = [
    { value: "pick", label: "Existing tasks", icon: "flag" },
    { value: "new", label: "New task", icon: "plus" },
  ];
  let addOpen = $state(false);
  let addTarget = $state<Milestone | null>(null);
  let addMode = $state<AddMode>("pick");
  let pickSearch = $state("");
  const picked = new SvelteSet<number>();

  /** Tasks in no milestone (stashed ones aren't in `tasks`): open ones as in Up next, then the done ones. */
  let unassigned = $derived(tasks.filter((t) => t.milestone_id === null));
  let pickable = $derived.by(() => {
    const q = pickSearch.trim().toLowerCase();
    const matching = q ? unassigned.filter((t) => t.title.toLowerCase().includes(q)) : unassigned;
    const order = byUpNext(todayString());
    return {
      open: matching.filter((t) => !t.is_done).sort(order),
      done: matching.filter((t) => t.is_done).sort(order),
    };
  });

  function openAddToMilestone(m: Milestone) {
    addTarget = m;
    addOpen = true;
    pickSearch = "";
    picked.clear();
    taskDraft = emptyTask(projectId, { milestone_id: m.id });
    addMode = unassigned.length > 0 ? "pick" : "new";
  }

  function togglePicked(id: number) {
    if (picked.has(id)) picked.delete(id);
    else picked.add(id);
  }

  async function saveAddToMilestone() {
    const m = addTarget;
    if (!m || (addMode === "new" && !taskDraft.title.trim())) return;
    addOpen = false;
    if (addMode === "new") {
      await addTask(taskDraft);
      toast.success("Task added");
    } else {
      const ids = [...picked];
      if (ids.length === 0) return;
      const undo = await setTasksMilestone(ids, m.id);
      openMilestones.add(m.id);
      await reload();
      toast.undo(`Added ${ids.length} ${ids.length === 1 ? "task" : "tasks"} to ${m.title}`, async () => {
        await undo();
        await reload();
      });
      return;
    }
    openMilestones.add(m.id);
    await reload();
  }

  /** The first milestone not reached yet, in date order (no date last). */
  let nextMilestone = $derived(
    milestones
      .filter((m) => !m.is_done)
      .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.id - b.id)[0] ?? null
  );

  async function openPath(action: (path: string) => Promise<void>, path: string) {
    try {
      await action(path);
    } catch (e) {
      toast.error(`Couldn't open ${path}`, e);
    }
  }

  async function openRepo() {
    if (!repo) return;
    try {
      await openUrl(repo.url);
    } catch (e) {
      toast.error(`Couldn't open ${repo.url}`, e);
    }
  }

  // ----- Project edit / delete -----
  let projectFormOpen = $state(false);
  useEditing(() => (projectFormOpen ? { table: "projects", id: projectId } : null));
  let projectDraft = $state<ProjectInput>(emptyProject());
  let confirmProjectDelete = $state(false);

  async function openProjectEdit() {
    if (!project) return;
    // Only the edit form needs them, so they load here rather than on every reload.
    [clients, categories] = await Promise.all([getClients("client"), getCategories()]);
    projectDraft = {
      category_id: validCategoryId(project.category_id, categories),
      client_id: project.client_id,
      name: project.name,
      description: project.description,
      status: project.status,
      deadline: project.deadline,
      color: project.color,
      local_path: project.local_path,
    };
    projectFormOpen = true;
  }

  async function saveProject() {
    if (!projectDraft.name.trim()) return;
    if (isClientCategory(projectDraft.category_id, categories) && projectDraft.client_id === null) return;
    await updateProject(projectId, projectDraft);
    projectFormOpen = false;
    toast.success("Project saved");
    await reload();
  }

  async function togglePinned() {
    if (!project) return;
    const wasPinned = !!project.pinned_at;
    await setProjectPinned(projectId, !wasPinned);
    await reload();
    toast.success(wasPinned ? "Unpinned" : "Pinned to Today");
  }

  async function removeProject() {
    const name = project?.name ?? "Project";
    await deleteProject(projectId);
    confirmProjectDelete = false;
    toast.success(`“${name}” deleted`);
    await goto("/projects");
  }

  // ----- Milestones -----
  let milestoneFormOpen = $state(false);
  let editingMilestoneId = $state<number | null>(null);
  useEditing(() => (milestoneFormOpen && editingMilestoneId !== null ? { table: "milestones", id: editingMilestoneId } : null));
  let milestoneDraft = $state<MilestoneInput>({ project_id: 0, title: "", description: "", start_date: null, due_date: null });
  let milestoneToDelete = $state<Milestone | null>(null);

  function openNewMilestone() {
    editingMilestoneId = null;
    milestoneDraft = { project_id: projectId, title: "", description: "", start_date: null, due_date: null };
    milestoneFormOpen = true;
  }

  function openEditMilestone(m: Milestone) {
    editingMilestoneId = m.id;
    milestoneDraft = { project_id: m.project_id, title: m.title, description: m.description, start_date: m.start_date, due_date: m.due_date };
    milestoneFormOpen = true;
  }

  async function saveMilestone() {
    if (!milestoneDraft.title.trim()) return;
    if (editingMilestoneId === null) await addMilestone(milestoneDraft);
    else await updateMilestone(editingMilestoneId, milestoneDraft);
    toast.success(editingMilestoneId === null ? "Milestone added" : "Milestone saved");
    milestoneFormOpen = false;
    await reload();
  }

  /** Ticking a milestone also completes its open tasks, so that comes with Undo. */
  async function toggleMilestone(m: Milestone) {
    const undo = await setMilestoneDone(m.id, !m.is_done);
    await reload();
    if (!m.is_done && milestoneProgress(m.id).total > 0) {
      toast.undo("Milestone reached", async () => {
        await undo();
        await reload();
      });
    }
  }

  async function removeMilestone() {
    if (!milestoneToDelete) return;
    await deleteMilestone(milestoneToDelete.id);
    toast.success(`Milestone “${milestoneToDelete.title}” deleted`);
    milestoneToDelete = null;
    await reload();
  }

  // ----- Tasks: list or board, optionally one milestone -----
  type TaskView = "list" | "board";
  let taskView = $state<TaskView>("list");
  let milestoneFilter = $state<number | "none" | "all">("all");

  // The list/board choice is remembered per project (a display preference, so localStorage).
  const viewKey = (id: number) => `milestonespace.taskView.${id}`;

  function readTaskView(id: number): TaskView {
    try {
      return localStorage.getItem(viewKey(id)) === "board" ? "board" : "list";
    } catch {
      return "list";
    }
  }

  function setTaskView(view: TaskView) {
    taskView = view;
    try {
      localStorage.setItem(viewKey(projectId), view);
    } catch {
      // Still applied until the page is left.
    }
  }

  let visibleTasks = $derived(
    milestoneFilter === "all"
      ? tasks
      : tasks.filter((t) => t.milestone_id === (milestoneFilter === "none" ? null : milestoneFilter))
  );

  /** Drag and drop: show the move right away, then save and reload. */
  async function moveTask(task: Task, status: TaskStatus, orderedIds: number[]) {
    tasks = tasks.map((t) => {
      const order = orderedIds.indexOf(t.id);
      if (t.id === task.id) return { ...t, status, is_done: status === "done", board_order: order };
      return order === -1 ? t : { ...t, board_order: order };
    });
    await moveTaskOnBoard(task.id, status, orderedIds);
    await reload();
  }

  let taskFormOpen = $state(false);
  let editingTaskId = $state<number | null>(null);
  useEditing(() => (taskFormOpen && editingTaskId !== null ? { table: "tasks", id: editingTaskId } : null));
  let taskDraft = $state<TaskInput>(emptyTask(0));

  /** New tasks go into the filtered milestone, and the board column they were added from. */
  function openNewTask(
    milestoneId: number | null = typeof milestoneFilter === "number" ? milestoneFilter : null,
    status: TaskStatus = "todo"
  ) {
    editingTaskId = null;
    taskDraft = emptyTask(projectId, { milestone_id: milestoneId, status });
    taskFormOpen = true;
  }

  function openEditTask(t: Task) {
    editingTaskId = t.id;
    taskDraft = {
      project_id: t.project_id,
      milestone_id: t.milestone_id,
      title: t.title,
      priority: t.priority,
      due_date: t.due_date,
      status: t.status,
      mentions: t.mentions,
    };
    taskFormOpen = true;
  }

  async function saveTask() {
    if (!taskDraft.title.trim()) return;
    if (editingTaskId === null) await addTask(taskDraft);
    else await updateTask(editingTaskId, taskDraft);
    toast.success(editingTaskId === null ? "Task added" : "Task saved");
    taskFormOpen = false;
    await reload();
  }

  async function toggleTask(t: Task) {
    await setTaskDone(t.id, !t.is_done);
    await reload();
  }

  async function togglePlanned(t: Task) {
    const planned = t.planned_for === todayString();
    await setTasksPlanned([t.id], planned ? null : todayString());
    await reload();
    toast.success(planned ? "Removed from Today" : "Added to Today");
  }

  async function removeTask(t: Task) {
    const undo = await deleteTask(t.id);
    await reload();
    toast.undo("Task deleted", async () => {
      await undo();
      await reload();
    });
  }

  // ----- Stash: tasks parked for later, out of every list, Today and reminders until restored -----

  let stashOpen = $state(false);

  async function moveToStash(t: Task) {
    const undo = await stashTask(t.id);
    await reload();
    toast.undo("Moved to stash", async () => {
      await undo();
      await reload();
    });
  }

  async function restoreFromStash(t: Task) {
    await unstashTask(t.id);
    await reload();
    toast.success("Back in the task list");
  }

  function deleteEditingTask() {
    const t = [...tasks, ...stashed].find((x) => x.id === editingTaskId);
    taskFormOpen = false;
    if (t) removeTask(t);
  }

  useShortcuts({
    n: () => openNewTask(),
    m: openNewMilestone,
    e: openProjectEdit,
    o: () => project?.local_path && openPath(openFolder, project.local_path),
    v: () => project?.local_path && openPath(openInVsCode, project.local_path),
    c: () => project?.local_path && openPath(openInTerminal, project.local_path),
    r: openRepo,
    "1": () => setTab("overview"),
    "2": () => setTab("tasks"),
    "3": () => setTab("milestones"),
    "4": () => setTab("info"),
    b: () => {
      setTab("tasks");
      setTaskView(taskView === "board" ? "list" : "board");
    },
  });
</script>

{#if project}
  <PageHeader title={project.name} back={{ href: "/projects", label: "Projects" }}>
    {#snippet leading()}
      <ProjectAvatar name={project!.name} color={project!.color} size={56} />
    {/snippet}
    {#snippet meta()}
      <!-- Equal items, each an icon and its text, spaced alike (no separators). -->
      <p class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-ui text-muted">
        <StatusBadge status={project!.status} />
        <span class="inline-flex min-w-0 items-center gap-1.5">
          <CategoryIcon icon={project!.category_icon} size={14} />
          <span class="truncate">{project!.category_name ?? "Project"}</span>
        </span>
        {#if project!.client_name && project!.client_id !== null}
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <Icon name="user" size={14} />
            <a
              href="/network/{project!.client_id}"
              class="truncate hover:text-strong hover:underline"
              title="Open {project!.client_name} in your Network">{project!.client_name}</a
            >
          </span>
        {/if}
        {#if project!.deadline}
          <span class="inline-flex items-center gap-1.5" title="Project deadline">
            <Icon name="calendar" size={14} />
            <span>Due <DeadlineLabel date={project!.deadline} done={project!.status === "completed"} inherit /></span>
          </span>
        {/if}
        {#if people.length > 0}
          <!-- The people on its tasks, so you see who's involved at a glance. -->
          <span class="flex max-w-80 min-w-0"><TaskPeople mentions={people} icon="clients" iconSize={14} /></span>
        {/if}
      </p>
    {/snippet}
    {#snippet actions()}
      <!-- Icon buttons, so the header keeps room for the title: the repo, the folder's three ways in, then the pin. -->
      <div class="flex items-center gap-0.5">
        {#if repo}
          <button type="button" class="icon-btn size-10.5" aria-label="Open repository" title="Open {repo.title} (R)" onclick={openRepo}>
            <Icon name="github" size={18} />
          </button>
        {/if}
        {#if project!.local_path}
          {@const path = project!.local_path}
          <button type="button" class="icon-btn size-10.5" aria-label="Open folder" title="Open folder in Explorer (O)" onclick={() => openPath(openFolder, path)}>
            <Icon name="folder" size={18} />
          </button>
          <button type="button" class="icon-btn size-10.5" aria-label="Open in VS Code" title="Open in VS Code (V)" onclick={() => openPath(openInVsCode, path)}>
            <Icon name="code" size={18} />
          </button>
          <button type="button" class="icon-btn size-10.5" aria-label="Open in terminal" title="Open in terminal (C)" onclick={() => openPath(openInTerminal, path)}>
            <Icon name="terminal" size={18} />
          </button>
        {/if}
        {#if repo || project!.local_path}
          <span class="mx-1.5 h-5 w-px bg-line" aria-hidden="true"></span>
        {/if}
        <button
          type="button"
          class="icon-btn size-10.5 {project!.pinned_at ? 'text-accent-text hover:text-accent-text' : ''}"
          aria-label={project!.pinned_at ? "Unpin from Today" : "Pin to Today"}
          title={project!.pinned_at ? "Pinned to Today (click to unpin)" : "Pin to Today"}
          aria-pressed={!!project!.pinned_at}
          onclick={togglePinned}
        >
          <Icon name="pin" size={18} />
        </button>
      </div>
      <button type="button" class="btn btn-secondary h-10.5" title="Edit project (E)" aria-label="Edit project" onclick={openProjectEdit}>
        <Icon name="edit" size={15} /><span class="hidden lg:inline">Edit</span>
      </button>
      <button type="button" class="btn btn-primary btn-lg" title="New task (N)" onclick={() => openNewTask()}>
        <Icon name="plus" size={18} />Add task
      </button>
    {/snippet}
  </PageHeader>

  <div class="page">
    <div class="mt-5.5">
      <Tabs
        variant="underline"
        options={[
          { value: "overview", label: "Overview" },
          { value: "tasks", label: "Tasks", count: openTasks || "" },
          { value: "milestones", label: "Milestones", count: milestones.length || "" },
          { value: "info", label: "Notes & links" },
        ]}
        value={tab}
        onchange={setTab}
        label="Project sections"
      />
    </div>
  </div>

  <div class="page space-y-5 pt-6 pb-12">
    {#if tab === "overview"}
      {#if isEmpty}
        <!-- A project with no tasks yet: what to do first, and what's optional. -->
        <section class="card card-accent space-y-4 px-6 py-5" aria-label="Get this project going">
          <div>
            <h2 class="card-title">Get this project going</h2>
            <p class="text-ui text-muted">Start by writing down the tasks: type one, press Enter, then the next.</p>
          </div>
          <form class="add-bar" onsubmit={addQuickTask}>
            <input
              {@attach focusOnMount}
              bind:value={newTaskText}
              placeholder="What's the first thing to do?"
              aria-label="New task"
            />
            <button type="submit" class="btn btn-primary btn-lg shrink-0" disabled={!newTaskText.trim()}>Add</button>
          </form>
          <div>
            <p class="eyebrow mb-2">Optional</p>
            <ul class="grid grid-cols-[repeat(auto-fit,minmax(11.25rem,1fr))] gap-2.5">
              {#each starterSteps as step (step.title)}
                <li>
                  <button
                    type="button"
                    class="transition-control flex h-full w-full cursor-pointer flex-col items-start gap-2 rounded-item border p-3.5 text-left hover:border-accent/50 active:translate-y-px {step.done
                      ? 'border-accent/15'
                      : 'border-accent/25 bg-accent/5'}"
                    onclick={step.go}
                  >
                    <span
                      class="grid size-6 place-items-center rounded-full border-[1.5px] {step.done
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-accent/45 text-accent-text-strong'}"
                    >
                      <Icon name={step.done ? "check" : step.icon} size={13} />
                    </span>
                    <span class="text-ui font-semibold {step.done ? 'text-faint line-through' : 'text-strong'}">{step.title}</span>
                    <span class="text-xs text-faint">{step.hint}</span>
                    {#if step.done}<span class="sr-only">(done)</span>{/if}
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        </section>
      {:else}
        <!-- Three in a row once the page itself is wide enough (a container query, so the sidebar's width counts). -->
        <div class="@container">
          <div class="grid gap-3 @xl:grid-cols-3">
            <!-- Three small cards, one layout: the label with a detail on the right, then the figure with its note. -->
            <button type="button" class="card card-link flex flex-col gap-2 px-4 py-3.5 text-left" title="Open the task list" onclick={() => setTab("tasks")}>
              <span class="flex items-baseline justify-between gap-2 text-xs">
                <span class="text-muted">Progress</span>
                <span class="truncate text-faint">{doneTasks} of {tasks.length} done</span>
              </span>
              <span class="flex items-center gap-3">
                <span class="text-base font-semibold text-strong tabular-nums">
                  {tasks.length > 0 ? Math.round((doneTasks / tasks.length) * 100) : 0}%
                </span>
                <ProgressBar size="md" done={doneTasks} total={tasks.length} color={project.color} />
              </span>
            </button>

            <div class="card flex flex-col gap-2 px-4 py-3.5">
              {#if nextMilestone}
                {@const m = nextMilestone}
                {@const progress = milestoneProgress(m.id)}
                <p class="flex items-baseline justify-between gap-2 text-xs">
                  <span class="text-muted">Next milestone</span>
                  {#if progress.total > 0}
                    <span class="truncate text-faint">{progress.done} of {progress.total} done</span>
                  {/if}
                </p>
                <p class="flex min-w-0 items-baseline justify-between gap-3">
                  <button
                    type="button"
                    class="min-w-0 cursor-pointer truncate text-left text-base font-semibold text-strong transition-colors duration-150 hover:text-accent-text-strong"
                    title={m.title}
                    onclick={() => setTab("milestones")}
                  >
                    {m.title}
                  </button>
                  {#if m.start_date && daysUntil(m.start_date) > 0}
                    <span class="shrink-0 text-xs text-faint" title="Starts {formatWeekdayDate(m.start_date)}">{startText(m.start_date)}</span>
                  {:else if m.due_date}
                    <span class="shrink-0"><DeadlineLabel date={m.due_date} /></span>
                  {:else}
                    <button type="button" class="link shrink-0 text-xs" onclick={() => openEditMilestone(m)}>Set a date</button>
                  {/if}
                </p>
              {:else}
                <p class="text-xs text-muted">Next milestone</p>
                <p class="flex items-baseline justify-between gap-3">
                  <span class="text-base font-semibold text-strong">{milestones.length > 0 ? "All reached" : "None yet"}</span>
                  <button
                    type="button"
                    class="link shrink-0 text-xs"
                    title={milestones.length > 0 ? undefined : "Optional: split bigger work into steps"}
                    onclick={openNewMilestone}>Add one</button
                  >
                </p>
              {/if}
            </div>

            <div class="card flex flex-col gap-2 px-4 py-3.5">
              <p class="flex items-baseline justify-between gap-2 text-xs">
                <span class="text-muted">Project deadline</span>
                <button
                  type="button"
                  class="cursor-pointer truncate text-faint transition-colors duration-150 hover:text-strong"
                  onclick={() => setTab("tasks")}
                >
                  {openTasks} {openTasks === 1 ? "task" : "tasks"} open
                </button>
              </p>
              <p class="flex min-w-0 items-baseline justify-between gap-3">
                {#if project.deadline}
                  <span class="truncate text-base font-semibold text-strong" title={formatLongDate(project.deadline)}>{formatDate(project.deadline)}</span>
                  {#if project.status !== "completed"}
                    <!-- Relative only: the date itself is the figure next to it. -->
                    <span class="shrink-0"><DeadlineLabel date={project.deadline} relative /></span>
                  {/if}
                {:else}
                  <span class="text-base font-semibold text-strong">No deadline</span>
                  <button type="button" class="link shrink-0 text-xs" title="Optional" onclick={openProjectEdit}>Set one</button>
                {/if}
              </p>
            </div>
          </div>
        </div>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Up next{#if upNext.length > 0}<span class="count ml-2">{upNext.length}</span>{/if}</h2>
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => setTab("tasks")}>All tasks</button>
          </div>
          <div class="divide-y divide-line">
            {#each upNext.slice(0, UP_NEXT_LIMIT) as task (task.id)}
              <div animate:flip={{ duration: ms() }}>
                <TaskRow
                  {task}
                  ontoggle={completeUpNext}
                  onedit={openEditTask}
                  ondelete={removeTask}
                  onplan={togglePlanned}
                  onstash={moveToStash}
                />
              </div>
            {:else}
              <EmptyState
                compact
                icon="check-circle"
                message={tasks.length > 0 ? "All tasks done" : "No open tasks"}
                hint={tasks.length > 0
                  ? "Add what comes next below, or mark the project completed with Edit."
                  : "The rest are in the stash, on the Tasks tab."}
              />
            {/each}
            {#if upNext.length > UP_NEXT_LIMIT}
              {@const more = upNext.length - UP_NEXT_LIMIT}
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-1 px-5 py-3 text-left text-ui text-muted transition-colors duration-150 hover:bg-hover hover:text-strong"
                onclick={() => setTab("tasks")}
              >
                {more} more open {more === 1 ? "task" : "tasks"}<Icon name="chevron-right" size={15} />
              </button>
            {/if}
            <form class="flex items-center gap-2 px-4 py-3" onsubmit={addQuickTask}>
              <input class="input flex-1" bind:value={newTaskText} placeholder="Add a task and press Enter" aria-label="New task" />
              <button type="submit" class="btn btn-secondary shrink-0" disabled={!newTaskText.trim()}>
                <Icon name="plus" size={16} />Add
              </button>
            </form>
          </div>
        </section>
      {/if}

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">About</h2>
          <button type="button" class="btn btn-ghost btn-sm" onclick={openProjectEdit} title="Edit project (E)">
            <Icon name="edit" size={14} />Edit
          </button>
        </div>
        <div class="px-5 py-4">
          {#if project.description}
            <p class="text-sm whitespace-pre-line text-fg">{project.description}</p>
          {:else}
            <button type="button" class="link text-sm" onclick={openProjectEdit}>Add a description</button>
          {/if}
          <p class="mt-3 min-w-0 truncate border-t border-line pt-3 text-xs text-faint">
            Folder:
            {#if project.local_path}
              <span class="font-mono text-muted" title={project.local_path}>{project.local_path}</span>
            {:else}
              <button type="button" class="link" onclick={openProjectEdit}>Set a folder</button>
            {/if}
          </p>
        </div>
      </section>
    {:else if tab === "milestones"}
      <div class="flex items-center justify-between gap-3">
        <p class="text-ui text-muted">
          {milestones.filter((m) => m.is_done).length} of {milestones.length} reached.
        </p>
        <button type="button" class="btn btn-secondary btn-sm" onclick={openNewMilestone} title="New milestone (M)">
          <Icon name="plus" size={14} />Add milestone
        </button>
      </div>
      {#if milestones.length > 0}
        <ol>
          {#each milestones as m, i (m.id)}
            {@const progress = milestoneProgress(m.id)}
            {@const open = openMilestones.has(m.id)}
            <li class="flex gap-4">
              <div class="flex w-6 shrink-0 flex-col items-center">
                <!-- The same round toggle as a task's done check, on the timeline. -->
                <button
                  type="button"
                  class="transition-control mt-4.75 grid size-5.5 shrink-0 cursor-pointer place-items-center rounded-full border-2 active:scale-88 {m.is_done
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-faint/60 bg-canvas hover:border-accent'}"
                  aria-pressed={m.is_done}
                  aria-label={m.is_done ? `Mark ${m.title} as not reached` : `Mark ${m.title} as reached`}
                  title={m.is_done ? "Reached (click to reopen)" : "Mark as reached"}
                  onclick={() => toggleMilestone(m)}
                >
                  {#if m.is_done}<Icon name="check" size={13} />{/if}
                </button>
                {#if i < milestones.length - 1}<span class="w-0.5 flex-1 bg-line"></span>{/if}
              </div>
              <!-- The title button opens it from the keyboard; the rest of the card is a bigger click target. -->
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
              <div
                class="group/milestone card mb-3 flex min-w-0 flex-1 cursor-pointer flex-col transition-colors duration-150 hover:border-line-strong"
                onclick={(e) => onMilestoneCardClick(e, m.id)}
              >
                <div class="flex flex-col gap-2.5 px-4.5 py-4">
                  <div class="space-y-1">
                    <div class="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        class="flex min-w-0 cursor-pointer items-center gap-1.5 text-left font-semibold {m.is_done
                          ? 'text-faint line-through'
                          : 'text-strong'}"
                        aria-expanded={open}
                        title={open ? "Hide tasks" : "Show tasks"}
                        onclick={() => toggleMilestoneOpen(m.id)}
                      >
                        <span class="truncate">{m.title}</span>
                        <span class="shrink-0 text-faint transition-transform duration-150 ease-ui {open ? 'rotate-180' : ''}"><Icon name="down" size={16} /></span>
                      </button>
                      <div class="flex shrink-0 items-center gap-2">
                        <!-- Like .reveal, but for this card's own (named) group: the task rows inside have theirs. -->
                        <div
                          class="transition-control flex gap-0.5 opacity-0 group-hover/milestone:opacity-100 group-focus-within/milestone:opacity-100 focus-within:opacity-100"
                        >
                          <button type="button" class="icon-btn" aria-label="Add tasks to {m.title}" title="Add tasks" onclick={() => openAddToMilestone(m)}>
                            <Icon name="plus" size={16} />
                          </button>
                          <button type="button" class="icon-btn" aria-label="Edit milestone" title="Edit" onclick={() => openEditMilestone(m)}>
                            <Icon name="edit" size={16} />
                          </button>
                          <button
                            type="button"
                            class="icon-btn icon-btn-danger"
                            aria-label="Delete milestone"
                            title="Delete"
                            onclick={() => (milestoneToDelete = m)}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                        {#if m.start_date}
                          <span class="text-xs whitespace-nowrap text-faint" title="Starts {formatWeekdayDate(m.start_date)}">
                            {startText(m.start_date)}{m.due_date ? " ·" : ""}
                          </span>
                        {/if}
                        <DeadlineLabel date={m.due_date} done={m.is_done} />
                      </div>
                    </div>
                    {#if m.description}<p class="text-xs text-faint">{m.description}</p>{/if}
                  </div>
                  <div class="flex items-center gap-2.5">
                    <ProgressBar done={progress.done} total={progress.total} color={project.color} />
                    <span class="text-xs text-faint tabular-nums">{progress.done}/{progress.total} tasks</span>
                  </div>
                </div>
                {#if open}
                  <div
                    class="cursor-auto divide-y divide-line border-t border-line"
                    data-milestone-tasks
                    transition:slide={{ duration: ms() }}
                  >
                    {#each tasks.filter((t) => t.milestone_id === m.id) as task (task.id)}
                      <div animate:flip={{ duration: ms() }}>
                        <TaskRow
                          {task}
                          showMilestone={false}
                          ontoggle={toggleTask}
                          onedit={openEditTask}
                          ondelete={removeTask}
                          onplan={togglePlanned}
                          onstash={moveToStash}
                        />
                      </div>
                    {:else}
                      <p class="px-5 py-3.5 text-xs text-faint">
                        No tasks in this milestone yet.
                        <button type="button" class="link" onclick={() => openAddToMilestone(m)}>Add tasks</button>
                      </p>
                    {/each}
                    {#if progress.total > 0}
                      <div class="px-3 py-1.5">
                        <button type="button" class="btn btn-ghost btn-sm text-muted" onclick={() => openAddToMilestone(m)}>
                          <Icon name="plus" size={14} />Add tasks
                        </button>
                      </div>
                    {/if}
                  </div>
                {/if}
              </div>
            </li>
          {/each}
        </ol>
      {:else}
        <div class="card">
          <EmptyState
            icon="flag"
            message="No milestones yet"
            hint="Milestones split a project into steps, each with its own due date and tasks."
            action={{ label: "Add milestone", icon: "plus", primary: true, onclick: openNewMilestone }}
          />
        </div>
      {/if}
    {:else if tab === "tasks"}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-ui text-muted">
          {#if taskView === "board"}
            Drag cards between columns to change their status.
          {:else if visibleTasks.length > 0}
            {visibleTasks.filter((t) => t.is_done).length} of {visibleTasks.length} done.
          {/if}
        </p>
        <div class="toolbar">
          {#if milestones.length > 0}
            <select class="input input-sm w-52" bind:value={milestoneFilter} aria-label="Filter by milestone">
              <option value="all">All milestones</option>
              {#each milestones as m (m.id)}
                <option value={m.id}>{m.title}</option>
              {/each}
              <option value="none">No milestone</option>
            </select>
          {/if}
          <Tabs
            options={[
              { value: "list", label: "List" },
              { value: "board", label: "Board" },
            ]}
            value={taskView}
            onchange={setTaskView}
            label="Task view"
          />
        </div>
      </div>

      {#if taskView === "board"}
        <TaskBoard
          tasks={visibleTasks}
          onmove={moveTask}
          onedit={openEditTask}
          onadd={(status) => openNewTask(undefined, status)}
          ondelete={removeTask}
          onstash={moveToStash}
        />
      {:else}
        <section class="card divide-y divide-line">
          {#each visibleTasks as task (task.id)}
            <div animate:flip={{ duration: ms() }}>
              <TaskRow
                {task}
                ontoggle={toggleTask}
                onedit={openEditTask}
                ondelete={removeTask}
                onplan={togglePlanned}
                onstash={moveToStash}
              />
            </div>
          {:else}
            {#if tasks.length === 0}
              <EmptyState
                icon="tasks"
                message="No tasks yet"
                hint="Break the project into tasks you can check off."
                action={{ label: "Add your first task", icon: "plus", primary: true, onclick: () => openNewTask() }}
              />
            {:else}
              <EmptyState
                icon="flag"
                message="No tasks in this milestone"
                action={{ label: "Show all tasks", onclick: () => (milestoneFilter = "all") }}
              />
            {/if}
          {/each}
        </section>
      {/if}

      {#if stashed.length > 0}
        <StashSection count={stashed.length} bind:open={stashOpen} hint="Parked for later: not in lists, Today or reminders until you bring them back.">
          {#each stashed as task (task.id)}
            <div animate:flip={{ duration: ms() }}>
              <StashedTaskRow {task} onedit={openEditTask} onrestore={restoreFromStash} ondelete={removeTask} />
            </div>
          {/each}
        </StashSection>
      {/if}
    {:else}
      <div class="flex flex-wrap items-start gap-5">
        <div class="min-w-0 flex-[1_1_27.5rem]"><NoteBoard owner={{ type: "project", id: projectId }} /></div>
        <div class="flex min-w-0 flex-[1_1_17.5rem] flex-col gap-5">
          <ProjectLinks {projectId} onchange={(l) => (links = l)} />
          <ProjectDetails {projectId} />
        </div>
      </div>
    {/if}
  </div>
{:else if loaded}
  <PageHeader title="Project not found" back={{ href: "/projects", label: "Projects" }} />
  <div class="page pt-5 pb-12">
    <div class="card">
      <EmptyState
        icon="projects"
        message="Project not found"
        hint="It may have been deleted."
        action={{ label: "Back to Projects", onclick: () => goto("/projects") }}
      />
    </div>
  </div>
{:else}
  <!-- Loading: the header, the tabs and a list, where they will be. -->
  <div class="page pt-6 pb-12" aria-busy="true" aria-label="Loading">
    <span class="skeleton block h-3 w-20"></span>
    <div class="mt-5 flex items-center gap-3.5">
      <span class="skeleton size-11 shrink-0 rounded-item"></span>
      <span class="flex-1 space-y-3">
        <span class="skeleton block h-5 w-1/3"></span>
        <span class="skeleton block h-2.5 w-1/4"></span>
      </span>
    </div>
    <div class="mt-7 flex gap-7 border-b border-line pb-3.5">
      {#each [16, 12, 20, 22] as w, i (i)}<span class="skeleton block h-3" style="width: {w * 4}px"></span>{/each}
    </div>
    <div class="card mt-6"><Skeleton /></div>
  </div>
{/if}

<Modal
  open={projectFormOpen}
  title="Edit project"
  size="lg"
  onclose={() => (projectFormOpen = false)}
  onsubmit={saveProject}
  ondelete={() => {
    projectFormOpen = false;
    confirmProjectDelete = true;
  }}
  deleteLabel="Delete project"
>
  <ProjectForm bind:values={projectDraft} bind:clients bind:categories />
</Modal>

<Modal
  open={confirmProjectDelete}
  title="Delete project?"
  submitLabel="Delete project"
  danger
  onclose={() => (confirmProjectDelete = false)}
  onsubmit={removeProject}
>
  <p class="text-sm text-fg">
    <span class="font-medium text-strong">{project?.name}</span> will be deleted with its
    {milestones.length} milestone{milestones.length === 1 ? "" : "s"}, {tasks.length} task{tasks.length === 1 ? "" : "s"}, notes,
    links and details.
  </p>
  <p class="text-xs text-faint">This can't be undone, except by restoring a backup (Settings → Data and backup).</p>
</Modal>

<Modal
  open={milestoneFormOpen}
  title={editingMilestoneId === null ? "New milestone" : "Edit milestone"}
  submitLabel={editingMilestoneId === null ? "Add milestone" : "Save"}
  onclose={() => (milestoneFormOpen = false)}
  onsubmit={saveMilestone}
  ondelete={editingMilestoneId === null
    ? undefined
    : () => {
        milestoneFormOpen = false;
        milestoneToDelete = milestones.find((m) => m.id === editingMilestoneId) ?? null;
      }}
>
  <MilestoneForm bind:values={milestoneDraft} />
</Modal>

<Modal
  open={milestoneToDelete !== null}
  title="Delete milestone?"
  submitLabel="Delete milestone"
  danger
  onclose={() => (milestoneToDelete = null)}
  onsubmit={removeMilestone}
>
  <p class="text-sm text-fg">
    Delete <span class="font-medium text-strong">{milestoneToDelete?.title}</span>? Its tasks are kept but
    unlinked from the milestone.
  </p>
</Modal>

<Modal size="lg"
  open={taskFormOpen}
  title={editingTaskId === null ? "New task" : "Edit task"}
  submitLabel={editingTaskId === null ? "Add task" : "Save"}
  onclose={() => (taskFormOpen = false)}
  onsubmit={saveTask}
  ondelete={editingTaskId === null ? undefined : deleteEditingTask}
>
  {#snippet aside()}
    {#if project}<span class="flex min-w-0 items-center gap-1.5"><ProjectDot color={project.color} /><span class="truncate">{project.name}</span></span>{/if}
  {/snippet}
  <TaskForm bind:values={taskDraft} {milestones} />
</Modal>

{#snippet pickRow(task: Task)}
  <label class="flex cursor-pointer items-center gap-3 px-6 py-2 transition-colors duration-150 hover:bg-hover">
    <input type="checkbox" class="checkbox" checked={picked.has(task.id)} onchange={() => togglePicked(task.id)} />
    <p class="min-w-0 flex-1 truncate text-sm {task.is_done ? 'text-faint line-through' : 'text-fg'}">{task.title}</p>
    <PriorityBadge priority={task.priority} />
    <span class="min-w-22 shrink-0 text-right"><DeadlineLabel date={task.due_date} done={task.is_done} /></span>
  </label>
{/snippet}

<Modal
  open={addOpen}
  title="Add tasks to {addTarget?.title ?? ''}"
  description={addMode === "pick" ? "This project's tasks that aren't in a milestone yet." : "A new task in this milestone."}
  size="lg"
  submitLabel={addMode === "new" ? "Add task" : picked.size > 0 ? `Add ${picked.size} to milestone` : "Done"}
  onclose={() => (addOpen = false)}
  onsubmit={saveAddToMilestone}
>
  <Tabs options={ADD_MODES} bind:value={addMode} label="What to add" />
  {#if addMode === "new"}
    <TaskForm bind:values={taskDraft} {milestones} />
  {:else}
    <input class="input" placeholder="Search tasks" bind:value={pickSearch} aria-label="Search tasks" data-autofocus />
    <div class="-mx-6 max-h-[50vh] overflow-y-auto border-y border-line py-2">
      {#each pickable.open as task (task.id)}
        {@render pickRow(task)}
      {/each}
      {#if pickable.done.length > 0}
        <p class="eyebrow px-6 pt-3 pb-1">Done</p>
        {#each pickable.done as task (task.id)}
          {@render pickRow(task)}
        {/each}
      {/if}
      {#if pickable.open.length + pickable.done.length === 0}
        <EmptyState
          icon={unassigned.length === 0 ? "check-circle" : "search"}
          compact
          message={unassigned.length === 0 ? "Every task here is already in a milestone" : "No tasks match your search"}
          hint={unassigned.length === 0 ? "Make a new one in the New task tab." : undefined}
        />
      {/if}
    </div>
  {/if}
</Modal>
