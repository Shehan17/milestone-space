<script lang="ts">
  import { onMount } from "svelte";
  import CategoryForm from "$lib/components/CategoryForm.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Skeleton from "$lib/components/Skeleton.svelte";
  import { addCategory, deleteCategory, getCategories, updateCategory } from "$lib/db";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import type { Category, CategoryInput } from "$lib/types";

  let categories = $state<Category[]>([]);
  let loaded = $state(false);
  let busy = $state(false);

  let formOpen = $state(false);
  let editingId = $state<number | null>(null);
  let draft = $state<CategoryInput>({ name: "", description: "" });
  let toDelete = $state<Category | null>(null);

  async function load() {
    categories = await getCategories();
    loaded = true;
  }

  onMount(load);

  function openNew() {
    editingId = null;
    draft = { name: "", description: "" };
    formOpen = true;
  }

  function openEdit(category: Category) {
    editingId = category.id;
    draft = { name: category.name, description: category.description };
    formOpen = true;
  }

  async function save() {
    if (!draft.name.trim() || busy) return;
    if (
      categories.some(
        (c) => c.id !== editingId && c.name.trim().toLowerCase() === draft.name.trim().toLowerCase()
      )
    )
      return;
    busy = true;
    try {
      if (editingId === null) await addCategory(draft);
      else await updateCategory(editingId, draft);
      toast.success(editingId === null ? "Category added" : "Category saved");
      formOpen = false;
      await load();
    } finally {
      busy = false;
    }
  }

  async function confirmDelete() {
    if (!toDelete || busy) return;
    const category = toDelete;
    busy = true;
    try {
      const undo = await deleteCategory(category.id);
      toDelete = null;
      await load();
      toast.undo(`Category “${category.name}” deleted — its projects moved to Personal`, async () => {
        await undo();
        await load();
      });
    } finally {
      busy = false;
    }
  }

  useShortcuts({ n: openNew });
</script>

<PageHeader narrow title="Categories" subtitle="Group projects by kind. Add your own, or rename the three defaults.">
  {#snippet actions()}
    <button type="button" class="btn btn-primary btn-lg" onclick={openNew} title="New category (N)">
      <Icon name="plus" size={18} />New category
    </button>
  {/snippet}
</PageHeader>

<div class="page page-narrow pt-5 pb-12">
  <div class="card divide-y divide-line">
    {#if !loaded}
      <Skeleton />
    {:else}
      {#each categories as category (category.id)}
        <div class="group list-row py-3.5">
          <span class="grid size-9.5 shrink-0 place-items-center rounded-item bg-selected text-accent-text" aria-hidden="true">
            <Icon name="tags" size={17} />
          </span>
          <div class="min-w-0 flex-1 text-left">
            <p class="truncate font-medium text-strong">
              {category.name}
              {#if category.is_builtin}
                <span class="badge ml-1">Default</span>
              {/if}
            </p>
            <p class="truncate text-xs text-faint">{category.description || "No description"}</p>
          </div>
          <span class="shrink-0 text-xs text-muted tabular-nums">
            {category.project_count}
            {category.project_count === 1 ? "project" : "projects"}
          </span>
          <div class="flex shrink-0 gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
            <button type="button" class="icon-btn" aria-label="Edit {category.name}" title="Edit" onclick={() => openEdit(category)}>
              <Icon name="edit" size={16} />
            </button>
            {#if !category.is_builtin}
              <button
                type="button"
                class="icon-btn icon-btn-danger"
                aria-label="Delete {category.name}"
                title="Delete"
                onclick={() => (toDelete = category)}
              >
                <Icon name="trash" size={16} />
              </button>
            {/if}
          </div>
        </div>
      {:else}
        <EmptyState
          icon="tags"
          message="No categories yet"
          hint="Categories are the choices you see when creating a project."
          action={{ label: "New category", icon: "plus", primary: true, onclick: openNew }}
        />
      {/each}
    {/if}
  </div>
</div>

<Modal
  open={formOpen}
  title={editingId === null ? "New category" : "Edit category"}
  submitLabel={editingId === null ? "Add category" : "Save"}
  onclose={() => (formOpen = false)}
  onsubmit={save}
  ondelete={editingId === null || categories.find((c) => c.id === editingId)?.is_builtin
    ? undefined
    : () => {
        formOpen = false;
        toDelete = categories.find((c) => c.id === editingId) ?? null;
      }}
  deleteLabel="Delete category"
>
  <CategoryForm bind:values={draft} {categories} {editingId} />
</Modal>

<Modal
  open={toDelete !== null}
  title="Delete category?"
  submitLabel="Delete category"
  danger
  onclose={() => (toDelete = null)}
  onsubmit={confirmDelete}
>
  <p class="text-sm text-fg">
    Delete <span class="font-medium text-strong">{toDelete?.name}</span>?
    {#if toDelete?.project_count}
      Its {toDelete.project_count}
      {toDelete.project_count === 1 ? "project moves" : "projects move"} to Personal — no projects are deleted.
    {/if}
  </p>
  <p class="mt-2 text-xs text-faint">You can undo this right after deleting.</p>
</Modal>
