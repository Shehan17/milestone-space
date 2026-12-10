<!--
  A category: its name, icon, whether its projects are for a client, and a description. `clientProjectCount` is
  how many of its projects have a client: "For clients" can't be turned off while there are any.
-->
<script lang="ts">
  import { CATEGORY_ICONS, type Category, type CategoryIcon as IconId, type CategoryInput } from "$lib/types";
  import CategoryIcon from "./CategoryIcon.svelte";
  import Field from "./Field.svelte";

  let {
    values = $bindable(),
    categories = [],
    editingId = null,
    clientProjectCount = 0,
  }: {
    values: CategoryInput;
    categories: Pick<Category, "id" | "name">[];
    editingId?: number | null;
    clientProjectCount?: number;
  } = $props();

  const uid = $props.id();

  let name = $derived(values.name.trim());
  let taken = $derived(
    categories.some((c) => c.id !== editingId && c.name.trim().toLowerCase() === name.toLowerCase())
  );
  let clientsError = $derived(
    !values.for_clients && clientProjectCount > 0
      ? `${clientProjectCount === 1 ? "A project here has" : `${clientProjectCount} projects here have`} a client: move ${clientProjectCount === 1 ? "it" : "them"} first`
      : null
  );

  let iconButtons = $state<HTMLButtonElement[]>([]);

  // The icons are one radio group: ← / → pick the previous / next one.
  function oniconkey(event: KeyboardEvent, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + CATEGORY_ICONS.length) % CATEGORY_ICONS.length;
    values.icon = CATEGORY_ICONS[next];
    iconButtons[next]?.focus();
  }

  const pickIcon = (icon: IconId) => (values.icon = icon);
</script>

<Field
  label="Name"
  error={!name ? "Give the category a name" : taken ? "A category with that name already exists" : null}
>
  <input class="input" bind:value={values.name} required maxlength="60" data-autofocus placeholder="e.g. Freelance" />
</Field>

<div>
  <span id="{uid}-icon" class="mb-1 block text-xs font-medium text-muted">Icon</span>
  <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="{uid}-icon">
    {#each CATEGORY_ICONS as icon, i (icon)}
      {@const picked = values.icon === icon}
      <button
        bind:this={iconButtons[i]}
        type="button"
        role="radio"
        aria-checked={picked}
        aria-label={icon.replace("-", " ")}
        title={icon.replace("-", " ")}
        tabindex={picked ? 0 : -1}
        class="grid size-9 cursor-pointer place-items-center rounded-item border transition-colors duration-150 {picked
          ? 'border-accent bg-accent/15 text-accent-text-strong'
          : 'border-line text-muted hover:border-line-strong hover:bg-hover hover:text-strong'}"
        onclick={() => pickIcon(icon)}
        onkeydown={(event) => oniconkey(event, i)}
      >
        <CategoryIcon {icon} size={17} />
      </button>
    {/each}
  </div>
</div>

<!-- Field also blocks Save while "For clients" can't be turned off. -->
<Field
  label="Clients"
  for="{uid}-clients"
  error={clientsError}
  hint={values.for_clients ? "The project form asks which client the project is for." : "Projects here aren't for a client."}
>
  <label class="flex cursor-pointer items-center gap-3 text-sm text-fg">
    <input id="{uid}-clients" type="checkbox" class="switch" bind:checked={values.for_clients} />
    Projects here are for a client
  </label>
</Field>

<Field label="Description" hint="Shown under the category when creating a project.">
  <textarea
    class="input"
    rows="2"
    bind:value={values.description}
    placeholder="What kind of projects belong here?"
  ></textarea>
</Field>
