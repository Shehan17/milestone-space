<!--
  A person's page in the Network: the tasks they're on (open first, done folded away), their projects if they're a
  client, and their notes. This is where "what's with Kasun?" is answered.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { flip } from "svelte/animate";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import DeadlineLabel from "$lib/components/DeadlineLabel.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import NoteBoard from "$lib/components/NoteBoard.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import PersonForm from "$lib/components/PersonForm.svelte";
  import ProgressBar from "$lib/components/ProgressBar.svelte";
  import ProjectAvatar from "$lib/components/ProjectAvatar.svelte";
  import RoleBadge from "$lib/components/RoleBadge.svelte";
  import Skeleton from "$lib/components/Skeleton.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import TaskForm, { defaultProjectId, emptyTask, rememberProject } from "$lib/components/TaskForm.svelte";
  import TaskRow from "$lib/components/TaskRow.svelte";
  import {
    addTask,
    deleteClient,
    deleteTask,
    getClient,
    getMilestones,
    getProjects,
    getTasks,
    setTaskDone,
    setTaskStatus,
    setTasksPlanned,
    updateClient,
    updateTask,
  } from "$lib/db";
  import { todayString } from "$lib/dates";
  import { ms } from "$lib/motion";
  import { mentionOf, personDeleteWarning } from "$lib/people";
  import { useEditing } from "$lib/editing.svelte";
  import { onDataChanged } from "$lib/quickadd.svelte";
  import { isArchived } from "$lib/settings.svelte";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import { byUrgency, emptyClient, type Client, type ClientInput, type Milestone, type Project, type Task, type TaskInput } from "$lib/types";

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  let personId = $derived(Number(page.params.id));

  let person = $state<Client | null>(null);
  let tasks = $state<Task[]>([]);
  let allProjects = $state<Project[]>([]);
  let milestones = $state<Milestone[]>([]);
  let loaded = $state(false);
  let showDone = $state(false);

  async function load(id: number) {
    const [c, t, p, m] = await Promise.all([getClient(id), getTasks(), getProjects(), getMilestones()]);
    person = c;
    tasks = t.filter((task) => task.mentions.some((mention) => mention.client_id === id));
    allProjects = p;
    milestones = m;
    loaded = true;
  }

  const reload = () => load(personId);

  $effect(() => {
    const id = personId;
    untrack(() => load(id));
  });

  onDataChanged(reload);

  let projects = $derived(allProjects.filter((p) => p.client_id === personId));
  let open = $derived(tasks.filter((t) => !t.is_done).sort(byUrgency));
  let done = $derived(tasks.filter((t) => t.is_done).sort((a, b) => b.id - a.id));

  // ----- Edit / delete the person -----
  let formOpen = $state(false);
  let personDraft = $state<ClientInput>(emptyClient());
  let confirmDelete = $state(false);

  function openEditPerson() {
    if (!person) return;
    personDraft = { name: person.name, role: person.role, email: person.email, phone: person.phone };
    formOpen = true;
  }

  async function savePerson() {
    if (!personDraft.name.trim()) return;
    await updateClient(personId, personDraft);
    formOpen = false;
    toast.success("Saved");
    await reload();
  }

  async function removePerson() {
    const name = person?.name ?? "They";
    await deleteClient(personId);
    confirmDelete = false;
    toast.success(`“${name}” deleted`);
    await goto("/network");
  }

  async function email(address: string) {
    try {
      await openUrl(`mailto:${address}`);
    } catch (e) {
      toast.error("Couldn't open your email app", e);
    }
  }

  // ----- Tasks -----
  let taskFormOpen = $state(false);
  let editingTaskId = $state<number | null>(null);
  useEditing(() => (taskFormOpen && editingTaskId !== null ? { table: "tasks", id: editingTaskId } : null));
  let taskDraft = $state<TaskInput>(emptyTask(null));

  // Projects a task can be moved to: the shown ones, plus the task's own.
  let formProjects = $derived(allProjects.filter((p) => (p.status !== "completed" && !isArchived(p)) || p.id === taskDraft.project_id));

  function openNewTask() {
    if (!person) return;
    editingTaskId = null;
    const shown = allProjects.filter((p) => p.status !== "completed" && !isArchived(p));
    // A client's task most likely belongs to one of their projects.
    const theirs = shown.find((p) => p.client_id === personId);
    taskDraft = emptyTask(theirs?.id ?? defaultProjectId(shown), { mentions: [mentionOf(person)] });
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
    if (editingTaskId === null) {
      await addTask(taskDraft);
      rememberProject(taskDraft.project_id);
    } else {
      await updateTask(editingTaskId, taskDraft);
    }
    const stillHere = taskDraft.mentions?.some((m) => m.client_id === personId);
    toast.success(stillHere ? (editingTaskId === null ? "Task added" : "Task saved") : `Task saved without ${person?.name ?? "them"}`);
    taskFormOpen = false;
    await reload();
  }

  async function toggle(t: Task) {
    await setTaskDone(t.id, !t.is_done);
    await reload();
    // Finished tasks go into the folded Done list, so say where it went and offer Undo.
    if (!t.is_done && !showDone) {
      toast.undo("Task completed", async () => {
        await setTaskStatus(t.id, t.status);
        await reload();
      });
    }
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

  function deleteEditingTask() {
    const t = tasks.find((x) => x.id === editingTaskId);
    taskFormOpen = false;
    if (t) removeTask(t);
  }

  useShortcuts({ n: openNewTask, e: openEditPerson });
</script>

{#if person}
  <PageHeader title={person.name} back={{ href: "/network", label: "Network" }}>
    {#snippet leading()}
      <span class="grid size-14 shrink-0 place-items-center rounded-full bg-selected text-figure font-semibold text-fg" aria-hidden="true">
        {person!.name.trim().charAt(0).toUpperCase() || "?"}
      </span>
    {/snippet}
    {#snippet meta()}
      <p class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-ui text-muted">
        <RoleBadge role={person!.role} />
        {#if person!.email}
          {@const address = person!.email}
          <button type="button" class="link truncate" title="Email {address}" onclick={() => email(address)}>{address}</button>
          <span aria-hidden="true">·</span>
        {/if}
        {#if person!.phone}
          <span class="select-text">{person!.phone}</span>
          <span aria-hidden="true">·</span>
        {/if}
        <span>{plural(person!.open_task_count, "open task")}</span>
        {#if person!.project_count > 0}
          <span aria-hidden="true">·</span>
          <span>{plural(person!.project_count, "project")}</span>
        {/if}
      </p>
    {/snippet}
    {#snippet actions()}
      <button type="button" class="btn btn-secondary h-10.5" title="Edit (E)" onclick={openEditPerson}>
        <Icon name="edit" size={15} />Edit
      </button>
      <button type="button" class="btn btn-primary btn-lg" title="New task with {person!.name} (N)" onclick={openNewTask}>
        <Icon name="plus" size={18} />New task
      </button>
    {/snippet}
  </PageHeader>

  <div class="page space-y-8 pt-6 pb-12">
    <section aria-labelledby="person-tasks" class="space-y-3">
      <h2 id="person-tasks" class="flex min-h-8 items-center gap-2 text-base font-semibold text-strong">
        Tasks {#if open.length > 0}<span class="count">{open.length}</span>{/if}
      </h2>
      <div class="card divide-y divide-line">
        {#each open as task (task.id)}
          <div animate:flip={{ duration: ms() }}>
            <TaskRow {task} showProject ontoggle={toggle} onedit={openEditTask} ondelete={removeTask} onplan={togglePlanned} />
          </div>
        {:else}
          <EmptyState
            compact
            icon="tasks"
            message={done.length > 0 ? "No open tasks" : `No tasks with ${person.name} yet`}
            hint="Add {person.name} under People on a task, or type @{person.name.split(' ')[0]} in quick capture."
            action={{ label: "New task", icon: "plus", onclick: openNewTask }}
          />
        {/each}
      </div>

      {#if done.length > 0}
        <section class="card">
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-2 px-5 py-3.5 text-left text-sm font-semibold text-muted transition-colors duration-150 hover:text-strong"
            aria-expanded={showDone}
            onclick={() => (showDone = !showDone)}
          >
            <Icon name={showDone ? "up" : "down"} size={16} />Done <span class="count">{done.length}</span>
          </button>
          {#if showDone}
            <div class="divide-y divide-line border-t border-line">
              {#each done as task (task.id)}
                <div animate:flip={{ duration: ms() }}>
                  <TaskRow {task} showProject ontoggle={toggle} onedit={openEditTask} ondelete={removeTask} />
                </div>
              {/each}
            </div>
          {/if}
        </section>
      {/if}
    </section>

    {#if person.role === "client" || projects.length > 0}
      <section aria-labelledby="person-projects">
        <h2 id="person-projects" class="mb-3 flex min-h-8 items-center gap-2 text-base font-semibold text-strong">
          Projects {#if projects.length > 0}<span class="count">{projects.length}</span>{/if}
        </h2>
        {#if projects.length > 0}
          <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-3.5">
            {#each projects as project (project.id)}
              {@const projectDone = project.task_count - project.open_task_count}
              <a
                href="/projects/{project.id}"
                class="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 transition-colors duration-150 hover:border-line-strong hover:bg-hover"
              >
                <div class="flex items-center gap-3">
                  <ProjectAvatar name={project.name} color={project.color} size={32} />
                  <p class="min-w-0 flex-1 truncate font-semibold text-strong">{project.name}</p>
                </div>
                <div class="flex items-center gap-2.5" title="{projectDone} of {project.task_count} tasks done">
                  <ProgressBar done={projectDone} total={project.task_count} color={project.color} />
                  <span class="text-xs text-muted tabular-nums">{project.open_task_count} open</span>
                </div>
                <div class="flex items-center justify-between gap-3">
                  <StatusBadge status={project.status} />
                  <DeadlineLabel date={project.deadline} done={project.status === "completed"} empty="No date" />
                </div>
              </a>
            {/each}
          </div>
        {:else}
          <div class="card">
            <EmptyState
              compact
              icon="projects"
              message="No projects for {person.name} yet"
              hint="Make a project in a category for clients (like Freelance) and pick {person.name} as its client: it shows up here."
            />
          </div>
        {/if}
      </section>
    {/if}

    <NoteBoard owner={{ type: "client", id: personId }} />
  </div>
{:else if loaded}
  <PageHeader title="Not found" back={{ href: "/network", label: "Network" }} />
  <div class="page pt-5 pb-12">
    <div class="card">
      <EmptyState
        icon="clients"
        message="This person isn't in your Network"
        hint="They may have been deleted."
        action={{ label: "Back to Network", onclick: () => goto("/network") }}
      />
    </div>
  </div>
{:else}
  <!-- Loading: the header and the task list, where they will be. -->
  <div class="page pt-6 pb-12" aria-busy="true" aria-label="Loading">
    <span class="skeleton block h-3 w-20"></span>
    <div class="mt-5 flex items-center gap-3.5">
      <span class="skeleton size-11 shrink-0"></span>
      <span class="flex-1 space-y-3">
        <span class="skeleton block h-5 w-1/3"></span>
        <span class="skeleton block h-2.5 w-1/4"></span>
      </span>
    </div>
    <div class="card mt-8"><Skeleton /></div>
  </div>
{/if}

<Modal
  open={formOpen}
  title="Edit {person?.name ?? ''}"
  onclose={() => (formOpen = false)}
  onsubmit={savePerson}
  ondelete={() => {
    formOpen = false;
    confirmDelete = true;
  }}
  deleteLabel="Delete"
>
  <PersonForm bind:values={personDraft} projectCount={person?.project_count ?? 0} />
</Modal>

<Modal
  open={confirmDelete}
  title="Delete {person?.name ?? ''}?"
  submitLabel="Delete"
  danger
  onclose={() => (confirmDelete = false)}
  onsubmit={removePerson}
>
  {#if person}
    <p class="text-sm text-fg">
      Delete <span class="font-medium text-strong">{person.name}</span> from your Network? {personDeleteWarning(person)}
    </p>
    {#if person.project_count}
      <p class="text-xs text-faint">This can't be undone, except by restoring a backup (Settings → Data and backup).</p>
    {/if}
  {/if}
</Modal>

<Modal size="lg"
  open={taskFormOpen}
  title={editingTaskId === null ? "New task" : "Edit task"}
  submitLabel={editingTaskId === null ? "Add task" : "Save"}
  onclose={() => (taskFormOpen = false)}
  onsubmit={saveTask}
  ondelete={editingTaskId === null ? undefined : deleteEditingTask}
>
  <TaskForm bind:values={taskDraft} projects={formProjects} {milestones} />
</Modal>
