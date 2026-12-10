<!--
  The task form's "People" field: the people on a task, as chips, and a field to add more. Focused (or with the
  chevron), it suggests your Network (Team first, then Other, then Clients) in a .menu like every select's; typing
  narrows it (↑ / ↓, Enter or click to add). A name that isn't in the Network yet is added to your Team when the task is
  saved (client_id null until then). Backspace in the empty field removes the last chip; Enter in the empty field saves
  the form as usual; Esc closes the menu first, then the dialog.
  The menu is a popover anchored to the field (top layer), so the dialog's scroll area never cuts it off, and it
  opens upward when there's no room below.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { mentionOf } from "$lib/people";
  import { getClients } from "$lib/db";
  import type { Client, PersonRole, TaskMention } from "$lib/types";
  import Icon from "./Icon.svelte";
  import RoleBadge from "./RoleBadge.svelte";

  let { id, selected, onchange }: { id: string; selected: TaskMention[]; onchange: (next: TaskMention[]) => void } = $props();

  /** Who is offered first: the people you hand work to. */
  const ROLE_ORDER: Record<PersonRole, number> = { team: 0, other: 1, client: 2 };

  let people = $state<Client[]>([]);
  let query = $state("");
  let active = $state(0);
  let focused = $state(false);
  /** Esc closed the menu; typing, ↑ / ↓ or the chevron open it again. */
  let dismissed = $state(false);
  /** ↑ / ↓ was used, so Enter picks even with nothing typed. */
  let browsing = $state(false);
  let input = $state<HTMLInputElement>();
  let menu = $state<HTMLUListElement>();

  let anchor = $derived(`--people-${id}`);

  onMount(async () => {
    const all = await getClients();
    people = all.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));
  });

  type Option = { kind: "person"; person: Client } | { kind: "new"; name: string };

  let options = $derived.by<Option[]>(() => {
    if (!focused || dismissed) return [];
    const q = query.trim().toLowerCase();
    const free = people.filter((p) => !selected.some((m) => m.client_id === p.id));
    const starts = q ? free.filter((p) => p.name.toLowerCase().startsWith(q)) : free;
    const rest = q ? free.filter((p) => !starts.includes(p) && [p.name, p.email, p.phone].some((v) => v.toLowerCase().includes(q))) : [];
    const list: Option[] = [...starts, ...rest].slice(0, 6).map((person) => ({ kind: "person", person }));
    const known = people.some((p) => p.name.trim().toLowerCase() === q) || selected.some((m) => m.name.trim().toLowerCase() === q);
    if (q && !known) list.push({ kind: "new", name: query.trim() });
    return list;
  });
  let open = $derived(options.length > 0);

  // A new query starts at the top of the list, with the menu open again.
  $effect(() => {
    void query;
    active = 0;
    dismissed = false;
  });

  // The menu is a manual popover: shown while there is something to pick.
  $effect(() => {
    if (!menu) return;
    const shown = menu.matches(":popover-open");
    if (open && !shown) menu.showPopover();
    else if (!open && shown) menu.hidePopover();
  });

  function pick(option: Option) {
    const mention: TaskMention = option.kind === "person" ? mentionOf(option.person) : { client_id: null, name: option.name, contact: "" };
    onchange([...selected, mention]);
    query = "";
    browsing = false;
    input?.focus();
  }

  function removeAt(index: number) {
    onchange(selected.filter((_, i) => i !== index));
    input?.focus();
  }

  /** The chevron: opens the suggestions (or closes them). */
  function toggleMenu() {
    if (open) dismissed = true;
    else {
      dismissed = false;
      input?.focus();
    }
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (dismissed) dismissed = false;
      if (options.length === 0) return;
      event.preventDefault();
      if (!browsing && !query.trim()) {
        browsing = true;
        active = event.key === "ArrowDown" ? 0 : options.length - 1;
      } else {
        active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      }
    } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      // With a name typed (or one chosen with ↑ / ↓), Enter adds it; otherwise it saves the form.
      if (!query.trim() && !browsing) return;
      event.preventDefault();
      if (options[active]) pick(options[active]);
    } else if (event.key === "Escape" && (open || query)) {
      // Closes the menu (then clears the field) instead of closing the dialog.
      event.preventDefault();
      event.stopPropagation();
      if (open) dismissed = true;
      else query = "";
      browsing = false;
    } else if (event.key === "Backspace" && !query && selected.length > 0) {
      event.preventDefault();
      removeAt(selected.length - 1);
    }
  }

  /** Highlighted in the menu: the typed match, or the one reached with ↑ / ↓. */
  const isActive = (i: number) => i === active && (browsing || query.trim() !== "");
</script>

<div>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- a click on the box's empty space focuses its field -->
  <div
    class="input flex min-h-10 cursor-text flex-wrap items-center gap-1.5 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25"
    style="anchor-name: {anchor}"
    onclick={(event) => {
      if (event.target === event.currentTarget) input?.focus();
    }}
  >
    {#each selected as person, i (person.client_id ?? `new-${person.name}`)}
      <span class="chip chip-on flex max-w-56 cursor-default items-center gap-1.5" title={person.contact || person.name}>
        <Icon name="user" size={12} />
        <span class="truncate">{person.name}</span>
        {#if person.client_id === null}<span class="text-2xs opacity-70">new</span>{/if}
        <button
          type="button"
          class="-mr-1 grid size-4 cursor-pointer place-items-center rounded-full hover:bg-accent/25"
          aria-label="Remove {person.name}"
          onclick={() => removeAt(i)}
        >
          <Icon name="x" size={11} />
        </button>
      </span>
    {/each}
    <input
      bind:this={input}
      bind:value={query}
      {id}
      class="h-7 min-w-28 flex-1 bg-transparent text-sm text-strong outline-none placeholder:text-faint"
      placeholder={selected.length ? "Add someone else…" : "Who is this task with? Pick or type a name"}
      autocomplete="off"
      role="combobox"
      aria-expanded={open}
      aria-controls="{id}-options"
      aria-activedescendant={open && isActive(active) ? `${id}-option-${active}` : undefined}
      onfocus={() => (focused = true)}
      onblur={() => {
        focused = false;
        browsing = false;
        dismissed = false;
      }}
      {onkeydown}
    />
    <!-- The same chevron as a select's; mousedown keeps the keyboard in the field. -->
    <button
      type="button"
      tabindex="-1"
      class="ms-auto grid size-6 shrink-0 cursor-pointer place-items-center rounded-control text-muted transition-colors duration-150 hover:text-strong"
      aria-label={open ? "Hide suggestions" : "Show suggestions"}
      onmousedown={(event) => event.preventDefault()}
      onclick={toggleMenu}
    >
      <span class="transition-transform duration-150 {open ? 'rotate-180' : ''}"><Icon name="down" size={16} /></span>
    </button>
  </div>

  <ul
    bind:this={menu}
    id="{id}-options"
    role="listbox"
    popover="manual"
    class="menu max-h-72 overflow-y-auto"
    style="position-anchor: {anchor}; inset: auto; top: anchor(bottom); left: anchor(left); width: anchor-size(width); margin: 4px 0 0; position-try-fallbacks: flip-block;"
  >
    {#each options as option, i (option.kind === "person" ? option.person.id : "new")}
      <li id="{id}-option-{i}" role="option" aria-selected={isActive(i)}>
        <button
          type="button"
          tabindex="-1"
          class="menu-item {isActive(i) ? 'menu-item-active' : 'hover:bg-hover hover:text-strong'}"
          onmousedown={(event) => event.preventDefault()}
          onclick={() => pick(option)}
        >
          {#if option.kind === "person"}
            <Icon name="user" size={14} />
            <span class="min-w-0 flex-1 truncate">{option.person.name}</span>
            {#if option.person.email || option.person.phone}
              <span class="hidden truncate text-xs text-faint sm:inline">{option.person.email || option.person.phone}</span>
            {/if}
            <RoleBadge role={option.person.role} />
          {:else}
            <Icon name="plus" size={14} />
            <span class="min-w-0 flex-1 truncate">Add “{option.name}” to your team</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
  {#if focused && people.length === 0 && !query.trim()}
    <p class="mt-1 px-1 text-xs text-faint">Type a name to add someone. They go into your Network (sidebar › More).</p>
  {/if}
</div>
