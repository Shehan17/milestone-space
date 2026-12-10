<script module lang="ts">
  import { settings } from "$lib/settings.svelte";
  import { PROJECT_COLORS, type ProjectInput } from "$lib/types";

  /** A blank project with the default category from Settings. */
  export function emptyProject(): ProjectInput {
    return {
      category_id: settings.default_category_id,
      client_id: null,
      name: "",
      description: "",
      status: "active",
      deadline: null,
      color: PROJECT_COLORS[0],
      local_path: null,
    };
  }
</script>

<script lang="ts">
  import { PROJECT_STATUSES, STATUS_LABELS, isClientCategory, validCategoryId, type Category } from "$lib/types";
  import { open } from "@tauri-apps/plugin-dialog";
  import { addCategory, addClient, getCategories, getClients } from "$lib/db";
  import { toast } from "$lib/toast.svelte";
  import CategoryIcon from "./CategoryIcon.svelte";
  import ColorPicker from "./ColorPicker.svelte";
  import DateInput from "./DateInput.svelte";
  import Field from "./Field.svelte";
  import Icon from "./Icon.svelte";
  import Tabs from "./Tabs.svelte";

  let {
    values = $bindable(),
    clients = $bindable(),
    categories = $bindable(),
  }: { values: ProjectInput; clients: { id: number; name: string }[]; categories: Category[] } = $props();

  const uid = $props.id();

  const statusOptions = PROJECT_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }));

  let selectedCategory = $derived(categories.find((c) => c.id === values.category_id) ?? null);
  let isClient = $derived(selectedCategory?.for_clients ?? false);

  // A saved default category may have been deleted since it was chosen.
  $effect(() => {
    if (categories.length) values.category_id = validCategoryId(values.category_id, categories);
  });

  function onCategoryChange(id: number) {
    values.category_id = id;
    const clientCategory = isClientCategory(id, categories);
    // Pick a client automatically so a client project is never saved without one.
    if (clientCategory && values.client_id === null) values.client_id = clients[0]?.id ?? null;
    if (!clientCategory) values.client_id = null;
  }

  async function browseFolder() {
    const folder = await open({ directory: true, defaultPath: values.local_path || undefined, title: "Project folder" });
    if (typeof folder === "string") values.local_path = folder;
  }

  // ----- A new client made right here, so a client project never needs a trip to the Network page -----
  let addingClient = $state(false); // with no clients yet, the name field shows anyway
  let newClient = $state("");
  let savingClient = $state(false);

  async function createClient() {
    const name = newClient.trim();
    if (!name || savingClient) return;
    savingClient = true;
    try {
      const id = await addClient({ name, role: "client", email: "", phone: "" });
      clients = await getClients("client");
      values.client_id = id;
      newClient = "";
      addingClient = false;
      toast.success(`“${name}” added to your clients`);
    } finally {
      savingClient = false;
    }
  }

  function onNewClientKey(event: KeyboardEvent) {
    // Enter adds the client instead of saving the whole project.
    if (event.key === "Enter" && !event.ctrlKey) {
      event.preventDefault();
      createClient();
    }
  }

  // ----- A new category made right here (icon and "for clients" can be set later on the Categories page) -----
  let addingCategory = $state(false);
  let newCategory = $state("");
  let savingCategory = $state(false);
  let categoryTaken = $derived(categories.some((c) => c.name.trim().toLowerCase() === newCategory.trim().toLowerCase()));

  async function createCategory() {
    const name = newCategory.trim();
    if (!name || categoryTaken || savingCategory) return;
    savingCategory = true;
    try {
      const id = await addCategory({ name, description: "", icon: "folder", for_clients: false });
      categories = await getCategories();
      onCategoryChange(id);
      newCategory = "";
      addingCategory = false;
      toast.success(`Category “${name}” added`);
    } finally {
      savingCategory = false;
    }
  }

  function onNewCategoryKey(event: KeyboardEvent) {
    // Enter adds the category instead of saving the whole project; Esc goes back to the list.
    if (event.key === "Enter" && !event.ctrlKey) {
      event.preventDefault();
      createCategory();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      addingCategory = false;
    }
  }
</script>

<Field label="Name" error={values.name.trim() ? null : "Give the project a name"}>
  <input class="input" bind:value={values.name} required data-autofocus placeholder="e.g. Website redesign" />
</Field>

<!-- Category is a dropdown in the user's order (Categories page); "New" adds one without leaving the form. -->
<div class="flex flex-wrap gap-x-4 gap-y-4">
  <div class="min-w-48 flex-1">
    <Field
      label="Category"
      for="{uid}-category"
      error={addingCategory && categoryTaken ? "A category with that name already exists" : null}
      hint={addingCategory ? undefined : selectedCategory?.description || undefined}
    >
      {#if addingCategory}
        <div class="flex gap-2">
          <!-- svelte-ignore a11y_autofocus -- opened by the New button, typing goes straight in -->
          <input
            id="{uid}-category"
            class="input"
            placeholder="New category name"
            maxlength="60"
            bind:value={newCategory}
            onkeydown={onNewCategoryKey}
            autofocus
          />
          <button
            type="button"
            class="btn btn-secondary shrink-0"
            disabled={!newCategory.trim() || categoryTaken || savingCategory}
            onclick={createCategory}
          >
            Add
          </button>
          <button type="button" class="btn btn-ghost shrink-0" onclick={() => (addingCategory = false)}>Cancel</button>
        </div>
      {:else}
        <div class="flex gap-2">
          <div class="relative min-w-0 flex-1">
            <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
              <CategoryIcon icon={selectedCategory?.icon} size={15} />
            </span>
            <select
              id="{uid}-category"
              class="input pl-9"
              value={values.category_id}
              onchange={(event) => onCategoryChange(Number(event.currentTarget.value))}
            >
              {#each categories as category (category.id)}
                <option value={category.id}>{category.name}</option>
              {/each}
            </select>
          </div>
          <button type="button" class="btn btn-secondary shrink-0" title="Add a category" onclick={() => (addingCategory = true)}>
            <Icon name="plus" size={14} />New
          </button>
        </div>
      {/if}
    </Field>
    <a href="/categories" class="link mt-1 inline-block text-xs">Manage categories</a>
  </div>
  <div>
    <span class="mb-1 block text-xs font-medium text-muted">Status</span>
    <Tabs options={statusOptions} bind:value={values.status} label="Project status" />
  </div>
</div>

{#if isClient}
  <Field
    label="Client"
    for="{uid}-client"
    error={values.client_id === null ? (clients.length ? "Choose a client" : "Add the client for this project") : null}
  >
    {#if addingClient || clients.length === 0}
      <div class="flex gap-2">
        <input
          id="{uid}-client"
          class="input"
          placeholder="New client name"
          bind:value={newClient}
          onkeydown={onNewClientKey}
        />
        <button type="button" class="btn btn-secondary shrink-0" disabled={!newClient.trim() || savingClient} onclick={createClient}>
          Add client
        </button>
        {#if clients.length > 0}
          <button type="button" class="btn btn-ghost shrink-0" onclick={() => (addingClient = false)}>Cancel</button>
        {/if}
      </div>
    {:else}
      <div class="flex gap-2">
        <select id="{uid}-client" class="input" bind:value={values.client_id}>
          {#each clients as client (client.id)}
            <option value={client.id}>{client.name}</option>
          {/each}
        </select>
        <button type="button" class="btn btn-secondary shrink-0" onclick={() => (addingClient = true)}>
          <Icon name="plus" size={14} />New
        </button>
      </div>
    {/if}
  </Field>
{/if}

<Field label="Deadline" for="{uid}-deadline">
  <DateInput id="{uid}-deadline" bind:value={values.deadline} />
</Field>

<ColorPicker bind:value={values.color} />

<Field label="Local folder" for="{uid}-folder" hint="Adds Open folder and VS Code buttons to the project.">
  <div class="flex gap-2">
    <input id="{uid}-folder" class="input" bind:value={values.local_path} placeholder="C:\Users\you\Projects\my-project" />
    <button type="button" class="btn btn-secondary shrink-0" onclick={browseFolder}>Browse…</button>
  </div>
</Field>

<Field label="Description">
  <textarea class="input" rows="2" bind:value={values.description} placeholder="What is this project about?"></textarea>
</Field>
