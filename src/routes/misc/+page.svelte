<!--
  General tasks (code: Misc): to-dos that don't need a project (cancel a subscription, pay a bill). They are
  tasks with no project, so the sun puts them on today's plan like any other task. A Misc task is
  just a title, a priority, an optional due date and mentions (no milestone or status). All tasks lists them too, last.
  S (or the box button) parks one in the Stash at the bottom: out of every list, Today and reminders until restored.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { flip } from "svelte/animate";
  import { slide } from "svelte/transition";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Skeleton from "$lib/components/Skeleton.svelte";
  import StashedTaskRow from "$lib/components/StashedTaskRow.svelte";
  import StashSection from "$lib/components/StashSection.svelte";
  import TaskForm, { emptyTask, rememberProject } from "$lib/components/TaskForm.svelte";
  import TaskRow from "$lib/components/TaskRow.svelte";
  import {
    addTask,
    deleteTask,
    getMilestones,
    getProjects,
    getStashedTasks,
    getTasks,
    setTaskDone,
    setTaskStatus,
    setTasksPlanned,
    stashTask,
    unstashTask,
    updateTask,
  } from "$lib/db";
  import { daysUntil, todayString } from "$lib/dates";
  import { ms } from "$lib/motion";
  import { useEditing } from "$lib/editing.svelte";
  import { onDataChanged } from "$lib/quickadd.svelte";
  import { isArchived } from "$lib/settings.svelte";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import { MISC_PAGE, type Milestone, type Priority, type Project, type Task, type TaskInput } from "$lib/types";

  let tasks = $state<Task[]>([]);
  /** General tasks parked in the Stash: shown only in the Stash section. */
  let stashed = $state<Task[]>([]);
  let projects = $state<Project[]>([]);
  let milestones = $state<Milestone[]>([]);
  let loaded = $state(false);
  let showDone = $state(false);
  let stashOpen = $state(false);

  async function load() {
    const [t, st, p, m] = await Promise.all([getTasks(), getStashedTasks(null), getProjects(), getMilestones()]);
    tasks = t.filter((task) => task.project_id === null);
    stashed = st;
    // For moving a task into a project from the edit dialog.
    projects = p.filter((project) => project.status !== "completed" && !isArchived(project));
    milestones = m;
    loaded = true;
  }

  onMount(load);
  onDataChanged(load);

  const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

  // Overdue or due within 3 days first (earliest first), then higher priority, then oldest first.
  const isDueSoon = (t: Task) => t.due_date !== null && daysUntil(t.due_date) <= 3;
  let open = $derived(
    tasks
      .filter((t) => !t.is_done)
      .sort(
        (a, b) =>
          Number(isDueSoon(b)) - Number(isDueSoon(a)) ||
          (isDueSoon(a) && isDueSoon(b) ? a.due_date!.localeCompare(b.due_date!) : 0) ||
          PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
          a.id - b.id
      )
  );
  let done = $derived(tasks.filter((t) => t.is_done).sort((a, b) => b.id - a.id));

  // ----- Add -----
  let newText = $state("");
  let newInput = $state<HTMLInputElement>();

  async function add(event: SubmitEvent) {
    event.preventDefault();
    if (!newText.trim()) return;
    await addTask(emptyTask(null, { title: newText }));
    newText = "";
    await load();
  }

  // ----- Row actions -----
  async function toggle(t: Task) {
    await setTaskDone(t.id, !t.is_done);
    await load();
    // Finished tasks go into the folded Done list, so say where it went and offer Undo.
    if (!t.is_done && !showDone) {
      toast.undo("Task completed", async () => {
        await setTaskStatus(t.id, t.status);
        await load();
      });
    }
  }

  async function togglePlanned(t: Task) {
    const planned = t.planned_for === todayString();
    await setTasksPlanned([t.id], planned ? null : todayString());
    await load();
    toast.success(planned ? "Removed from Today" : "Added to Today");
  }

  async function remove(t: Task) {
    const undo = await deleteTask(t.id);
    await load();
    toast.undo("Task deleted", async () => {
      await undo();
      await load();
    });
  }

  // ----- Stash: tasks parked for later, out of every list, Today and reminders until restored -----
  async function moveToStash(t: Task) {
    const undo = await stashTask(t.id);
    await load();
    toast.undo("Moved to stash", async () => {
      await undo();
      await load();
    });
  }

  async function restoreFromStash(t: Task) {
    await unstashTask(t.id);
    await load();
    toast.success("Back in General tasks");
  }

  // ----- Edit (also moves a task into a project) -----
  let editingId = $state<number | null>(null);
  useEditing(() => (editingId !== null ? { table: "tasks", id: editingId } : null));
  let draft = $state<TaskInput>(emptyTask(null));

  function openEdit(t: Task) {
    editingId = t.id;
    draft = { project_id: t.project_id, milestone_id: t.milestone_id, title: t.title, priority: t.priority, due_date: t.due_date, status: t.status, mentions: t.mentions };
  }

  async function saveEdit() {
    if (editingId === null || !draft.title.trim()) return;
    await updateTask(editingId, draft);
    editingId = null;
    const project = projects.find((p) => p.id === draft.project_id);
    if (project) rememberProject(project.id);
    toast.success(project ? `Moved to ${project.name}` : "Task saved");
    await load();
  }

  function deleteEditing() {
    const t = [...tasks, ...stashed].find((x) => x.id === editingId);
    editingId = null;
    if (t) remove(t);
  }

  useShortcuts({ n: () => newInput?.focus() });
</script>

<PageHeader
  narrow
  title={MISC_PAGE}
  help="To-dos that don't need a project, like cancelling a subscription, paying a bill or setting up a new project. Use the sun to add one to today's plan."
/>

<div class="page page-narrow space-y-4 pt-5 pb-12">
  <form class="add-bar" onsubmit={add}>
    <input
      bind:this={newInput}
      bind:value={newText}
      placeholder="Add a task and press Enter"
      aria-label="New general task"
      title="N"
    />
    <button type="submit" class="btn btn-primary btn-lg shrink-0" disabled={!newText.trim()}>Add</button>
  </form>

  <div class="card divide-y divide-line">
    {#if !loaded}
      <Skeleton />
    {:else}
      {#each open as task (task.id)}
        <div animate:flip={{ duration: ms() }}>
          <TaskRow {task} ontoggle={toggle} onedit={openEdit} ondelete={remove} onplan={togglePlanned} onstash={moveToStash} />
        </div>
      {:else}
        <EmptyState
          icon="shapes"
          message={done.length > 0 ? "All done" : "Nothing here yet"}
          hint="Things like cancelling a subscription, paying a bill or starting a new project."
          action={{ label: "Add a task", icon: "plus", onclick: () => newInput?.focus() }}
        />
      {/each}
    {/if}
  </div>

  {#if done.length > 0}
    <section class="card">
      <button
        type="button"
        class="flex min-h-14 w-full cursor-pointer items-center gap-2 px-5 py-3 text-left text-base font-semibold text-muted transition-colors duration-150 hover:text-strong"
        aria-expanded={showDone}
        onclick={() => (showDone = !showDone)}
      >
        <span class="transition-transform duration-150 ease-ui {showDone ? '' : '-rotate-90'}"><Icon name="down" size={16} /></span>
        Done <span class="count">{done.length}</span>
      </button>
      {#if showDone}
        <div class="divide-y divide-line border-t border-line" transition:slide={{ duration: ms() }}>
          {#each done as task (task.id)}
            <div animate:flip={{ duration: ms() }}>
              <TaskRow {task} ontoggle={toggle} onedit={openEdit} ondelete={remove} />
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if stashed.length > 0}
    <StashSection count={stashed.length} bind:open={stashOpen} hint="Parked for later: not in lists, Today or reminders until you bring them back.">
      {#each stashed as task (task.id)}
        <div animate:flip={{ duration: ms() }}>
          <StashedTaskRow {task} onedit={openEdit} onrestore={restoreFromStash} ondelete={remove} />
        </div>
      {/each}
    </StashSection>
  {/if}
</div>

<Modal size="lg" open={editingId !== null} title="Edit task" onclose={() => (editingId = null)} onsubmit={saveEdit} ondelete={deleteEditing}>
  <TaskForm bind:values={draft} {projects} {milestones} />
</Modal>
