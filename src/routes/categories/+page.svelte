<!--
  Categories: how projects are grouped. All of them are equal (migration v17): any can be renamed, reordered or
  deleted (its projects move to another one you pick; the last category stays). Each has an icon, and "for clients"
  makes the project form ask which client. The order here is the order everywhere (Projects page, pickers).
-->
<script lang="ts">
  import { onMount } from "svelte";
  import CategoryForm from "$lib/components/CategoryForm.svelte";
  import CategoryIcon from "$lib/components/CategoryIcon.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Skeleton from "$lib/components/Skeleton.svelte";
  import { addCategory, deleteCategory, getCategories, setCategoryOrder, updateCategory } from "$lib/db";
  import { settings, updateSettings } from "$lib/settings.svelte";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import type { Category, CategoryInput } from "$lib/types";

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const emptyCategory = (): CategoryInput => ({ name: "", description: "", icon: "folder", for_clients: false });

  let categories = $state<Category[]>([]);
  let loaded = $state(false);
  let busy = $state(false);

  let formOpen = $state(false);
  let editing = $state<Category | null>(null);
  let draft = $state<CategoryInput>(emptyCategory());

  async function load() {
    categories = await getCategories();
    loaded = true;
  }

  onMount(load);

  let defaultId = $derived(categories.some((c) => c.id === settings.default_category_id) ? settings.default_category_id : categories[0]?.id);

  function openNew() {
    editing = null;
    draft = emptyCategory();
    formOpen = true;
  }

  function openEdit(category: Category) {
    editing = category;
    draft = { name: category.name, description: category.description, icon: category.icon, for_clients: category.for_clients };
    formOpen = true;
  }

  async function save() {
    if (!draft.name.trim() || busy) return;
    if (categories.some((c) => c.id !== editing?.id && c.name.trim().toLowerCase() === draft.name.trim().toLowerCase())) return;
    busy = true;
    try {
      if (editing === null) await addCategory(draft);
      else await updateCategory(editing.id, draft);
      toast.success(editing === null ? `Category “${draft.name.trim()}” added` : "Category saved");
      formOpen = false;
      await load();
    } finally {
      busy = false;
    }
  }

  // ----- Order -----
  async function move(category: Category, by: -1 | 1) {
    const i = categories.findIndex((c) => c.id === category.id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= categories.length || busy) return;
    const ids = categories.map((c) => c.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    busy = true;
    try {
      await setCategoryOrder(ids);
      await load();
      // Keep the keyboard on the row that moved.
      document.querySelector<HTMLElement>(`[data-category-row="${category.id}"]`)?.focus();
    } finally {
      busy = false;
    }
  }

  function onrowkey(event: KeyboardEvent, category: Category) {
    if (event.target !== event.currentTarget) return;
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      move(category, event.key === "ArrowUp" ? -1 : 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      openEdit(category);
    }
  }

  async function makeDefault(category: Category) {
    await updateSettings({ default_category_id: category.id });
    toast.success(`New projects start in “${category.name}”`);
  }

  // ----- Delete: its projects and templates move to another category first -----
  let toDelete = $state<Category | null>(null);
  let moveTo = $state<number | null>(null);
  let others = $derived(categories.filter((c) => c.id !== toDelete?.id));
  let target = $derived(others.find((c) => c.id === moveTo) ?? null);
  /** Projects that would lose their client by moving to a category that isn't for clients. */
  let losingClients = $derived(toDelete && target && !target.for_clients ? toDelete.client_project_count : 0);

  function askDelete(category: Category) {
    if (categories.length <= 1) return;
    toDelete = category;
    const rest = categories.filter((c) => c.id !== category.id);
    // Suggest the default category, else one for clients when these projects have clients, else the first.
    moveTo =
      rest.find((c) => c.id === defaultId)?.id ??
      (category.client_project_count > 0 ? rest.find((c) => c.for_clients)?.id : undefined) ??
      rest[0]?.id ??
      null;
  }

  async function confirmDelete() {
    if (!toDelete || moveTo === null || busy) return;
    const category = toDelete;
    const into = categories.find((c) => c.id === moveTo);
    const wasDefault = defaultId === category.id;
    busy = true;
    try {
      const undo = await deleteCategory(category.id, moveTo);
      if (wasDefault) await updateSettings({ default_category_id: moveTo });
      toDelete = null;
      await load();
      const moved = category.project_count > 0 ? ` — its ${plural(category.project_count, "project")} moved to ${into?.name ?? "another category"}` : "";
      toast.undo(`Category “${category.name}” deleted${moved}`, async () => {
        await undo();
        if (wasDefault) await updateSettings({ default_category_id: category.id });
        await load();
      });
    } finally {
      busy = false;
    }
  }

  useShortcuts({ n: openNew });
</script>

<PageHeader narrow title="Categories" subtitle="Group your projects. This order is used everywhere: the Projects page tabs and every category list.">
  {#snippet actions()}
    <button type="button" class="btn btn-primary btn-lg" onclick={openNew} title="New category (N)">
      <Icon name="plus" size={18} />New category
    </button>
  {/snippet}
</PageHeader>

<div class="page page-narrow pt-5 pb-12">
  <div class="card divide-y divide-line" role="list" aria-label="Categories, in order">
    {#if !loaded}
      <Skeleton />
    {:else}
      {#each categories as category, i (category.id)}
        {@const isDefault = category.id === defaultId}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -- a focusable row: Enter edits, Alt+↑/↓ moves -->
        <div
          class="group list-row py-3.5 focus-visible:outline-offset-[-2px]"
          tabindex="0"
          role="listitem"
          data-category-row={category.id}
          aria-label="{category.name}. Enter to edit, Alt+Up or Alt+Down to move."
          onkeydown={(event) => onrowkey(event, category)}
        >
          <span class="grid size-9.5 shrink-0 place-items-center rounded-item bg-selected text-accent-text" aria-hidden="true">
            <CategoryIcon icon={category.icon} size={18} />
          </span>
          <button type="button" class="min-w-0 flex-1 cursor-pointer text-left" title="Edit" tabindex="-1" onclick={() => openEdit(category)}>
            <p class="flex items-center gap-2 font-medium text-strong">
              <span class="truncate">{category.name}</span>
              {#if isDefault}<span class="badge shrink-0 bg-accent/15 text-accent-text-strong" title="New projects start here">Default</span>{/if}
              {#if category.for_clients}<span class="badge shrink-0 bg-selected text-muted" title="The project form asks which client">For clients</span>{/if}
            </p>
            <p class="truncate text-xs text-faint">{category.description || "No description"}</p>
          </button>
          <a
            href="/projects?category={category.id}"
            class="shrink-0 rounded-control px-2 py-1 text-xs text-muted tabular-nums transition-colors duration-150 hover:bg-selected hover:text-strong"
            title="Show the projects in {category.name}"
          >
            {plural(category.project_count, "project")}
          </a>
          <div class="flex shrink-0 gap-0.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              class="icon-btn"
              aria-label="Move {category.name} up"
              title="Move up (Alt+↑)"
              disabled={i === 0}
              onclick={() => move(category, -1)}
            >
              <Icon name="arrow-up" size={16} />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Move {category.name} down"
              title="Move down (Alt+↓)"
              disabled={i === categories.length - 1}
              onclick={() => move(category, 1)}
            >
              <Icon name="arrow-down" size={16} />
            </button>
            <!-- On every row (lit on the default), so all rows' buttons take the same width and the counts line up. -->
            <button
              type="button"
              class="icon-btn {isDefault ? 'text-accent-text hover:text-accent-text' : ''}"
              aria-label={isDefault ? `${category.name} is the default` : `Make ${category.name} the default`}
              aria-pressed={isDefault}
              title={isDefault ? "Default: new projects start here" : "Make default: new projects start here"}
              onclick={() => {
                if (!isDefault) makeDefault(category);
              }}
            >
              <Icon name="star" size={16} />
            </button>
            <button type="button" class="icon-btn" aria-label="Edit {category.name}" title="Edit" onclick={() => openEdit(category)}>
              <Icon name="edit" size={16} />
            </button>
            <button
              type="button"
              class="icon-btn icon-btn-danger"
              aria-label="Delete {category.name}"
              title={categories.length <= 1 ? "Keep at least one category" : "Delete"}
              disabled={categories.length <= 1}
              onclick={() => askDelete(category)}
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      {:else}
        <EmptyState
          icon="layout-grid"
          message="No categories yet"
          hint="Categories are the choices you see when creating a project."
          action={{ label: "New category", icon: "plus", primary: true, onclick: openNew }}
        />
      {/each}
    {/if}
  </div>
  {#if loaded && categories.length > 1}
    <p class="mt-3 px-1 text-xs text-faint">Tip: focus a row and press Alt+↑ / Alt+↓ to move it, Enter to edit.</p>
  {/if}
</div>

<Modal
  open={formOpen}
  title={editing === null ? "New category" : `Edit ${editing.name}`}
  submitLabel={editing === null ? "Add category" : "Save"}
  onclose={() => (formOpen = false)}
  onsubmit={save}
  ondelete={editing === null || categories.length <= 1
    ? undefined
    : () => {
        formOpen = false;
        if (editing) askDelete(editing);
      }}
  deleteLabel="Delete category"
>
  <CategoryForm bind:values={draft} {categories} editingId={editing?.id ?? null} clientProjectCount={editing?.client_project_count ?? 0} />
</Modal>

<Modal
  open={toDelete !== null}
  title="Delete “{toDelete?.name ?? ''}”?"
  submitLabel="Delete category"
  danger
  onclose={() => (toDelete = null)}
  onsubmit={confirmDelete}
>
  {#if toDelete}
    {@const items = [
      toDelete.project_count > 0 ? plural(toDelete.project_count, "project") : "",
      toDelete.template_count > 0 ? plural(toDelete.template_count, "template") : "",
    ].filter(Boolean)}
    {#if items.length > 0}
      <label class="block text-sm text-fg">
        <span class="mb-1.5 block">Move its {items.join(" and ")} to</span>
        <select class="input" bind:value={moveTo}>
          {#each others as other (other.id)}
            <option value={other.id}>{other.name}{other.for_clients ? " (for clients)" : ""}</option>
          {/each}
        </select>
      </label>
      {#if losingClients > 0}
        <p class="text-xs text-warning">
          {losingClients === 1 ? "1 project loses its client" : `${losingClients} projects lose their client`}: “{target?.name}” isn't for clients.
        </p>
      {/if}
    {:else}
      <p class="text-sm text-fg">No projects or templates use it.</p>
    {/if}
    {#if defaultId === toDelete.id && target}
      <p class="text-xs text-faint">New projects will start in “{target.name}” instead.</p>
    {/if}
    <p class="text-xs text-faint">You can undo this right after deleting.</p>
  {/if}
</Modal>
