<!--
  The New dialog (sidebar button, or N on pages without their own N): one line for a task on today's plan, a task for a project,
  an idea for the Inbox, a General task (code: Misc), or a new project. In the text field ← / → change what to add and ↑ / ↓ the task's project.
  In a task, @name adds a person from your Network (Tab completes it; a new name joins your Team; see people.ts).
  The quick capture window (/quick) is the same idea from outside the app.
-->
<script lang="ts">
  import { tick } from "svelte";
  import { goto } from "$app/navigation";
  import { extractTags, tagCompleter, tagHint } from "$lib/people";
  import { addInboxItem, addProject, addTask, getCategories, getClients, getProjects } from "$lib/db";
  import { todayString } from "$lib/dates";
  import { notifyInboxChanged } from "$lib/inbox.svelte";
  import {
    KIND_LABELS,
    kindStep,
    notifyDataChanged,
    picksProject,
    projectChoices,
    projectStep,
    quickAdd,
    rememberCapture,
    stepIn,
    type QuickAddKind,
  } from "$lib/quickadd.svelte";
  import { isArchived } from "$lib/settings.svelte";
  import { toast } from "$lib/toast.svelte";
  import { MISC_LABEL, isClientCategory, validCategoryId, type Client, type Project } from "$lib/types";
  import FilterPills from "./FilterPills.svelte";
  import Icon from "./Icon.svelte";
  import Modal from "./Modal.svelte";
  import { emptyProject } from "./ProjectForm.svelte";
  import { defaultProjectId, emptyTask, rememberProject } from "./TaskForm.svelte";

  /** In ← / → order. */
  const KINDS: { value: QuickAddKind; label: string; title: string; placeholder: string }[] = [
    { value: "today", label: KIND_LABELS.today, title: "task for today", placeholder: "What do you need to do today?" },
    { value: "task", label: KIND_LABELS.task, title: "project task", placeholder: "What needs doing?" },
    { value: "idea", label: KIND_LABELS.idea, title: "Inbox idea", placeholder: "Jot it down, sort it later" },
    { value: "misc", label: KIND_LABELS.misc, title: "general task", placeholder: "A small everyday job" },
    { value: "project", label: KIND_LABELS.project, title: "project", placeholder: "Name the project" },
  ];

  let text = $state("");
  let projects = $state<Project[]>([]);
  /** The task's project; null for a Misc task. */
  let projectId = $state<number | null>(null);

  let kind = $derived(KINDS.find((k) => k.value === quickAdd.kind) ?? KINDS[0]);
  let projectIds = $derived(projectChoices(quickAdd.kind, projects));
  let isTask = $derived(quickAdd.kind === "today" || quickAdd.kind === "task" || quickAdd.kind === "misc");

  // @name in a task: your Network, where the caret is, and what Tab would pick.
  let people = $state<Client[]>([]);
  let caret = $state(0);
  let input = $state<HTMLInputElement>();
  const completer = tagCompleter();
  let hint = $derived(isTask ? tagHint(text, caret, people) : null);

  // Fresh each time it opens: the projects and people may have changed since.
  $effect(() => {
    if (!quickAdd.open) return;
    text = "";
    caret = 0;
    getProjects().then((all) => {
      projects = all.filter((p) => p.status !== "completed" && !isArchived(p));
      projectId = defaultProjectId(projects);
      fitProject();
    });
    getClients().then((all) => (people = all));
  });

  function trackCaret() {
    caret = input?.selectionStart ?? text.length;
  }

  /** A project task needs a project, not Misc. */
  function fitProject() {
    if (quickAdd.kind === "task" && projectId === null) projectId = projects[0]?.id ?? null;
  }

  // In the text field: ← / → what to add, ↑ / ↓ the task's project, Tab the @name being typed.
  function oninputkeydown(event: KeyboardEvent) {
    if (event.key === "Tab" && !event.shiftKey && isTask && input) {
      const done = completer.complete(text, input.selectionStart ?? text.length, people);
      if (done) {
        // Not the dialog's Tab focus trap either.
        event.preventDefault();
        event.stopPropagation();
        text = done.text;
        caret = done.caret;
        tick().then(() => input?.setSelectionRange(done.caret, done.caret));
        return;
      }
    }
    const by = kindStep(event);
    if (by) {
      quickAdd.kind = stepIn(KINDS.map((k) => k.value), quickAdd.kind, by);
      fitProject();
    } else if (picksProject(quickAdd.kind) && projectIds.length > 0) {
      const step = projectStep(event);
      if (step) projectId = stepIn(projectIds, projectId, step);
    }
  }

  function close() {
    quickAdd.open = false;
  }

  async function submit() {
    const value = text.trim();
    if (!value) return;
    // A task's @names become its people ("UI design @Kasun" → "UI design", with Kasun).
    const { title, mentions } = extractTags(value, people);
    const withNames = mentions.length > 0 ? ` with ${mentions.map((m) => m.name).join(", ")}` : "";
    if (isTask && !title) {
      toast.error("Add what the task is, as well as the names");
      return;
    }

    if (quickAdd.kind === "idea") {
      await addInboxItem(value);
      rememberCapture();
      close();
      await notifyInboxChanged();
      toast.success("Saved to Inbox", { action: { label: "Open", run: () => goto("/inbox") } });
    } else if (quickAdd.kind === "today") {
      await addTask(emptyTask(projectId, { title, mentions }), todayString());
      rememberProject(projectId);
      close();
      notifyDataChanged();
      const name = projects.find((p) => p.id === projectId)?.name;
      toast.success(`Task added to ${name ?? MISC_LABEL} and Today${withNames}`, { action: { label: "Open", run: () => goto("/") } });
    } else if (quickAdd.kind === "task") {
      const project = projects.find((p) => p.id === projectId);
      if (!project) return; // No active project: the dialog says so.
      await addTask(emptyTask(project.id, { title, mentions }));
      rememberProject(project.id);
      close();
      notifyDataChanged();
      toast.success(`Task added to ${project.name}${withNames}`, { action: { label: "Open", run: () => goto(`/projects/${project.id}?tab=tasks`) } });
    } else if (quickAdd.kind === "misc") {
      await addTask(emptyTask(null, { title, mentions }));
      close();
      notifyDataChanged();
      toast.success(`Task added to ${MISC_LABEL}${withNames}`, { action: { label: "Open", run: () => goto("/misc") } });
    } else {
      // A client project needs a client: the first one, or a category that isn't for clients when there is none.
      // Loaded here, not when the dialog opens, so a quick Enter can't see an empty list.
      const categories = await getCategories();
      const draft = { ...emptyProject(), name: value };
      draft.category_id = validCategoryId(draft.category_id, categories);
      if (isClientCategory(draft.category_id, categories)) {
        const [client] = await getClients("client");
        const other = categories.find((c) => !c.for_clients);
        if (client) draft.client_id = client.id;
        else if (other) draft.category_id = other.id;
        else {
          toast.error("Add a client first (Network), or a category that isn't for clients");
          return;
        }
      }
      const id = await addProject(draft);
      close();
      notifyDataChanged();
      toast.success(`Project “${value}” created`);
      await goto(`/projects/${id}?tab=overview`);
    }
  }
</script>

<Modal open={quickAdd.open} title="New {kind.title}" hideHeader size="lg" submitLabel="Add" onclose={close} onsubmit={submit}>
  <div class="flex items-start gap-3">
    <FilterPills options={KINDS} bind:value={quickAdd.kind} onchange={fitProject} label="What to add" />
    <span class="ml-auto hidden shrink-0 items-center gap-1 pt-1 text-xs text-faint sm:inline-flex" title="Change what to add from the text field"><kbd class="kbd">←</kbd><kbd class="kbd">→</kbd></span>
  </div>
  <!-- One field: the text, then the @name hint and the project under it. Its edge lights up while typing. -->
  <div
    class="transition-control rounded-item border border-line-strong bg-field focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25"
  >
    <input
      bind:this={input}
      class="h-13 w-full bg-transparent px-3.5 text-lg text-strong outline-none placeholder:text-faint"
      bind:value={text}
      placeholder={kind.placeholder}
      aria-label={kind.placeholder}
      autocomplete="off"
      data-autofocus
      onkeydown={oninputkeydown}
      oninput={trackCaret}
      onkeyup={trackCaret}
      onclick={trackCaret}
    />
    {#if hint}
      <!-- Typing an @name: what Tab picks, or the new Team member it makes on save. -->
      <p class="-mt-1 flex items-center gap-2 px-3.5 pb-3 text-xs text-muted" aria-live="polite">
        {#if hint.matches.length > 0}
          <kbd class="kbd">Tab</kbd>
          <span class="inline-flex min-w-0 items-center gap-1.5 text-strong"><Icon name="user" size={12} /><span class="truncate">{hint.matches[0].name}</span></span>
          {#if hint.matches.length > 1}<span class="truncate text-faint">or {hint.matches.slice(1, 3).map((c) => c.name).join(", ")}</span>{/if}
        {:else if hint.query.trim()}
          <Icon name="plus" size={12} /><span class="truncate">New team member “{hint.query.trim()}”, saved with the task</span>
        {:else}
          <span class="truncate">Type a name to put someone on the task</span>
        {/if}
      </p>
    {/if}
    {#if picksProject(quickAdd.kind)}
      {#if projectIds.length > 0}
        <label class="flex flex-wrap items-center gap-2 border-t border-line px-3.5 py-2.5 text-xs text-faint">
          Project
          <select class="input input-sm w-auto max-w-64 min-w-0 truncate" bind:value={projectId}>
            {#if quickAdd.kind === "today"}<option value={null}>{MISC_LABEL}</option>{/if}
            {#each projects as project (project.id)}
              <option value={project.id}>{project.name}</option>
            {/each}
          </select>
          <span class="inline-flex items-center gap-1" title="Change the project from the text field"><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd> to change</span>
        </label>
      {:else}
        <p class="border-t border-line px-3.5 py-2.5 text-xs text-faint">No active projects yet. Pick {MISC_LABEL}, or add a New project first.</p>
      {/if}
    {/if}
  </div>

  {#snippet footer()}
    {#if quickAdd.kind === "idea"}
      Goes to your Inbox.
    {:else if quickAdd.kind === "project"}
      Opens the new project.
    {:else if quickAdd.kind === "misc"}
      Adds to General tasks, not planned for a day.
    {:else if quickAdd.kind === "task"}
      Adds to the project, not planned for a day.
    {:else if projectId === null}
      Adds to General tasks and today's plan.
    {:else}
      Adds to the project and today's plan.
    {/if}
  {/snippet}
</Modal>
