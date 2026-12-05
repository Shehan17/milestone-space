<script lang="ts">
  import type { Category, CategoryInput } from "$lib/types";
  import Field from "./Field.svelte";

  let {
    values = $bindable(),
    categories = [],
    editingId = null,
  }: { values: CategoryInput; categories: Pick<Category, "id" | "name">[]; editingId?: number | null } = $props();

  let name = $derived(values.name.trim());
  let taken = $derived(
    categories.some((c) => c.id !== editingId && c.name.trim().toLowerCase() === name.toLowerCase())
  );
</script>

<Field
  label="Name"
  error={!name ? "Give the category a name" : taken ? "A category with that name already exists" : null}
>
  <input class="input" bind:value={values.name} required maxlength="60" data-autofocus placeholder="e.g. Freelance" />
</Field>
<Field label="Description" hint="Shown under the category when creating a project.">
  <textarea
    class="input"
    rows="2"
    bind:value={values.description}
    placeholder="What kind of projects belong here?"
  ></textarea>
</Field>
