<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import DeadlineLabel from "$lib/components/DeadlineLabel.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Field from "$lib/components/Field.svelte";
  import FilterPills from "$lib/components/FilterPills.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import ProgressBar from "$lib/components/ProgressBar.svelte";
  import ProjectForm, { emptyProject } from "$lib/components/ProjectForm.svelte";
  import SkeletonCards from "$lib/components/SkeletonCards.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import Tabs from "$lib/components/Tabs.svelte";
  import {
    addOutlineToProject,
    addProject,
    getCategories,
    getClients,
    getProjects,
    getProjectTemplates,
    setProjectPinned,
  } from "$lib/db";
  import { onDataChanged } from "$lib/quickadd.svelte";
  import { isArchived, settings } from "$lib/settings.svelte";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { describeOutline, parseOutline } from "$lib/templates";
  import { openFolder, openInVsCode } from "$lib/system";
  import { toast } from "$lib/toast.svelte";
  import {
    categoryIcon,
    PROJECT_STATUSES,
    STATUS_LABELS,
    isClientCategory,
    validCategoryId,
    type Category,
    type Client,
    type Project,
    type ProjectInput,
    type ProjectStatus,
    type ProjectTemplate,
  } from "$lib/types";

  let projects = $state<Project[]>([]);
  let clients = $state<Client[]>([]);
  let categories = $state<Category[]>([]);
  let templates = $state<ProjectTemplate[]>([]);
  let loaded = $state(false);
  let statusFilter = $state<ProjectStatus | "all">("all");

  // /projects?category=2 (a category pill, or a category's project count on the Categories page) shows one category.
  let categoryParam = $derived(Number(page.url.searchParams.get("category")) || null);
  let typeFilter = $derived<number | "all">(
    categoryParam !== null && categories.some((c) => c.id === categoryParam) ? categoryParam : "all"
  );

  /** Changes the category filter in the URL, keeping ?client=. */
  function setTypeFilter(next: number | "all") {
    const params = new URLSearchParams(page.url.searchParams);
    if (next === "all") params.delete("category");
    else params.set("category", String(next));
    const query = params.toString();
    goto(query ? `/projects?${query}` : "/projects", { replaceState: true, keepFocus: true, noScroll: true });
  }

  // /projects?client=3 (from the Network page) shows one client's projects.
  let clientFilter = $derived(Number(page.url.searchParams.get("client")) || null);
  let filterClient = $derived(clients.find((c) => c.id === clientFilter) ?? null);

  let formOpen = $state(false);
  let draft = $state<ProjectInput>(emptyProject());

  let ofClient = $derived(clientFilter === null ? projects : projects.filter((p) => p.client_id === clientFilter));
  // With "Move to Archive" (Settings), completed projects only show under the Archive tab.
  let listed = $derived(ofClient.filter((p) => !isArchived(p)));
  let ofType = $derived(typeFilter === "all" ? ofClient : ofClient.filter((p) => p.category_id === typeFilter));
  // Pinned first, then Active, On hold, Completed (PROJECT_STATUSES order; pinned ones too); within each, the
  // deadline order from getProjects() (the sort is stable).
  let visible = $derived(
    (statusFilter === "all" ? ofType.filter((p) => !isArchived(p)) : ofType.filter((p) => p.status === statusFilter)).toSorted(
      (a, b) =>
        Number(!a.pinned_at) - Number(!b.pinned_at) || PROJECT_STATUSES.indexOf(a.status) - PROJECT_STATUSES.indexOf(b.status)
    )
  );

  let typeTabs = $derived([
    { value: "all" as const, label: "All", count: listed.length },
    ...categories.map((c) => ({ value: c.id, label: c.name, icon: categoryIcon(c.icon), count: listed.filter((p) => p.category_id === c.id).length })),
  ]);

  // Status counts follow the selected type.
  let statusTabs = $derived([
    { value: "all" as const, label: "Any status", count: undefined },
    ...PROJECT_STATUSES.map((s) => ({
      value: s,
      label: s === "completed" && settings.completed_projects === "archive" ? "Archive" : STATUS_LABELS[s],
      count: ofType.filter((p) => p.status === s).length,
    })),
  ]);

  let filtered = $derived(typeFilter !== "all" || statusFilter !== "all" || clientFilter !== null);

  function clearFilters() {
    statusFilter = "all";
    if (typeFilter !== "all" || clientFilter !== null) goto("/projects", { replaceState: true, keepFocus: true, noScroll: true });
  }

  async function load() {
    const [p, c, cats, t] = await Promise.all([getProjects(), getClients("client"), getCategories(), getProjectTemplates()]);
    projects = p;
    clients = c;
    categories = cats;
    templates = t;
    loaded = true;
  }

  onDataChanged(load);

  onMount(async () => {
    await load();
    // /projects?new=1 (e.g. from the Today page's welcome message) opens the form right away.
    if (page.url.searchParams.has("new")) {
      openNew();
      goto("/projects", { replaceState: true, keepFocus: true, noScroll: true });
    }
  });

  // Templates (made on the Settings page) fill in the form and add their milestones and tasks.
  let template = $state<ProjectTemplate | null>(null);

  function useTemplate(t: ProjectTemplate | null) {
    template = t;
    if (!t) return;
    draft.category_id = validCategoryId(t.category_id, categories);
    draft.color = t.color;
    if (!draft.description.trim()) draft.description = t.description;
    if (isClientCategory(draft.category_id, categories) && draft.client_id === null) draft.client_id = clients[0]?.id ?? null;
  }

  function openNew() {
    draft = emptyProject();
    draft.category_id = validCategoryId(draft.category_id, categories);
    template = null;
    // Start with the category and client that are being viewed.
    if (typeFilter !== "all") draft.category_id = typeFilter;
    if (filterClient) {
      draft.category_id = (isClientCategory(draft.category_id, categories) ? draft.category_id : categories.find((c) => c.for_clients)?.id) ?? draft.category_id;
      draft.client_id = filterClient.id;
    } else if (isClientCategory(draft.category_id, categories)) {
      draft.client_id = clients[0]?.id ?? null;
    }
    formOpen = true;
  }

  async function togglePinned(project: Project) {
    await setProjectPinned(project.id, !project.pinned_at);
    await load();
    toast.success(project.pinned_at ? "Unpinned" : "Pinned to Today");
  }

  async function openPath(action: (path: string) => Promise<void>, path: string) {
    try {
      await action(path);
    } catch (e) {
      toast.error(`Couldn't open ${path}`, e);
    }
  }

  async function save() {
    if (!draft.name.trim()) return;
    if (isClientCategory(draft.category_id, categories) && draft.client_id === null) return;
    const id = await addProject(draft);
    if (template) await addOutlineToProject(id, parseOutline(template.outline), settings.default_priority);
    formOpen = false;
    toast.success(`Project “${draft.name.trim()}” created`);
    // Straight to the new project's Overview: "Get this project going" takes its first tasks, milestones and deadline.
    await goto(`/projects/${id}?tab=overview`);
  }

  useShortcuts({ n: openNew });
</script>

<PageHeader title="Projects" help="Each project holds its milestones, tasks and notes. Open one to work on it.">
  {#snippet actions()}
    <button type="button" class="btn btn-primary btn-lg" onclick={openNew} title="New project (N)">
      <Icon name="plus" size={18} />New project
    </button>
  {/snippet}
</PageHeader>

<div class="page space-y-4.5 pt-5 pb-12">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap items-center gap-3">
      <FilterPills options={typeTabs} value={typeFilter} onchange={setTypeFilter} label="Project category" />
      <a href="/categories" class="icon-btn size-9" aria-label="Edit categories" title="Rename, reorder or add categories (G then K)">
        <Icon name="edit" size={15} />
      </a>
      {#if filterClient}
        <span class="pill pill-on pr-1.5">
          <Icon name="clients" size={14} />{filterClient.name}
          <button
            type="button"
            class="icon-btn p-0.5 text-accent-text-strong"
            aria-label="Show all clients"
            onclick={() => goto("/projects", { replaceState: true, keepFocus: true, noScroll: true })}
          >
            <Icon name="x" size={14} />
          </button>
        </span>
      {/if}
    </div>
    <Tabs options={statusTabs} bind:value={statusFilter} label="Project status" />
  </div>

  {#if !loaded}
    <SkeletonCards />
  {:else if visible.length > 0}
    <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3.5">
      {#each visible as project (project.id)}
        {@const done = project.task_count - project.open_task_count}
        <!--
          At rest a card shows only the name, category · client, progress and the due date, and On hold / Completed
          in the top corner, faintly tinted with the project's color (.project-card). Its buttons float over the top corner on
          hover or keyboard focus, so they take no room.
          The link covers the whole card; the buttons sit above it. Not .card: its clipping would hide the focus ring.
        -->
        <article class="card-link project-card group" style:--tint={project.color}>
          <a href="/projects/{project.id}" class="absolute inset-0 rounded-card" aria-label={project.name}></a>
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <p class="flex min-w-0 items-center gap-1.5">
                <span class="truncate text-base font-semibold text-strong" title={project.name}>{project.name}</span>
                {#if project.pinned_at}
                  <span class="shrink-0 text-accent-text" title="Pinned to Today"><Icon name="pin" size={13} /></span>
                {/if}
              </p>
              <!-- Category and client shorten separately, so a long category doesn't hide the client. -->
              <p class="mt-0.5 flex min-w-0 gap-1.5 text-xs text-muted">
                <span class="truncate">{project.category_name ?? "Project"}</span>
                {#if project.client_name}
                  <span aria-hidden="true">·</span><span class="truncate" title={project.client_name}>{project.client_name}</span>
                {/if}
              </p>
            </div>
            <!-- On hold / Completed in the top corner, where it's seen first (Active is the normal case: nothing). -->
            {#if project.status !== "active"}
              <span class="mt-0.5 shrink-0"><StatusBadge status={project.status} /></span>
            {/if}
          </div>

          <div
            class="reveal pointer-events-none absolute top-3 right-3 flex gap-0.5 rounded-item border border-line bg-raised p-0.5 shadow-card group-focus-within:pointer-events-auto group-hover:pointer-events-auto"
          >
            {#if project.local_path}
              {@const path = project.local_path}
              <button type="button" class="icon-btn" aria-label="Open folder" title="Open folder" onclick={() => openPath(openFolder, path)}>
                <Icon name="folder" size={16} />
              </button>
              <button type="button" class="icon-btn" aria-label="Open in VS Code" title="Open in VS Code" onclick={() => openPath(openInVsCode, path)}>
                <Icon name="code" size={16} />
              </button>
            {/if}
            <button
              type="button"
              class="icon-btn {project.pinned_at ? 'text-accent-text hover:text-accent-text' : ''}"
              aria-label={project.pinned_at ? "Unpin" : "Pin to Today"}
              aria-pressed={!!project.pinned_at}
              title={project.pinned_at ? "Unpin from Today" : "Pin to Today"}
              onclick={() => togglePinned(project)}
            >
              <Icon name="pin" size={16} />
            </button>
          </div>

          <div class="mt-auto space-y-2.5">
            {#if project.task_count > 0}
              <ProgressBar {done} total={project.task_count} color={project.color} />
            {/if}
            <div class="flex items-center justify-between gap-3 text-xs">
              <span class="truncate text-muted tabular-nums">
                {project.task_count > 0 ? `${done} of ${project.task_count} done` : "No tasks yet"}
              </span>
              <span class="shrink-0"><DeadlineLabel date={project.deadline} done={project.status === "completed"} /></span>
            </div>
          </div>
        </article>
      {/each}
    </div>
  {:else}
    <div class="card">
      {#if projects.length === 0}
        <EmptyState
          icon="projects"
          message="No projects yet"
          hint="A project holds milestones and tasks: client work, a personal idea or a course."
          action={{ label: "New project", icon: "plus", primary: true, onclick: openNew }}
        />
      {:else if filtered}
        <EmptyState icon="search" message="No projects match these filters" action={{ label: "Clear filters", onclick: clearFilters }} />
      {:else}
        <EmptyState
          icon="projects"
          message="No open projects"
          hint="Completed projects are under Archive."
          action={{ label: "New project", icon: "plus", onclick: openNew }}
        />
      {/if}
    </div>
  {/if}
</div>

<Modal open={formOpen} title="New project" size="lg" submitLabel="Create project" onclose={() => (formOpen = false)} onsubmit={save}>
  {#if templates.length > 0}
    <Field label="Template" hint={template ? `Adds ${describeOutline(template.outline)}.` : undefined}>
      <select
        class="input"
        value={template?.id ?? ""}
        onchange={(e) => useTemplate(templates.find((t) => t.id === Number(e.currentTarget.value)) ?? null)}
      >
        <option value="">No template</option>
        {#each templates as t (t.id)}
          <option value={t.id}>{t.name} ({describeOutline(t.outline)})</option>
        {/each}
      </select>
    </Field>
  {/if}
  <ProjectForm bind:values={draft} bind:clients bind:categories />
</Modal>
