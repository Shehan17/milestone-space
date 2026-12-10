<!--
  Network: your clients, your team and anyone else you work with (the clients table). Each person has a role you
  choose: Client (projects can be for them), Team (people you work with or hand tasks to) or Other. The tab is kept
  in the URL (/network?role=team). A row opens the person's page: their tasks, projects and notes.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import FilterPills from "$lib/components/FilterPills.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import PersonForm from "$lib/components/PersonForm.svelte";
  import RoleBadge from "$lib/components/RoleBadge.svelte";
  import Skeleton from "$lib/components/Skeleton.svelte";
  import { addClient, deleteClient, getClients, updateClient } from "$lib/db";
  import { personDeleteWarning } from "$lib/people";
  import { onDataChanged } from "$lib/quickadd.svelte";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import { ROLES, ROLE_HINTS, emptyClient, type Client, type ClientInput, type PersonRole } from "$lib/types";

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  type Tab = PersonRole | "all";
  const TAB_LABELS: Record<Tab, string> = { all: "All", client: "Clients", team: "Team", other: "Other" };
  /** The header button on each tab, and the role a new person starts with. */
  const NEW_LABELS: Record<Tab, string> = { all: "New person", client: "New client", team: "New team member", other: "New person" };
  const EMPTY: Record<Tab, { message: string; hint: string }> = {
    all: {
      message: "No one in your Network yet",
      hint: "Add your clients, the people you work with, and anyone else. Then put them on tasks under People, or type @name in quick capture.",
    },
    client: { message: "No clients yet", hint: `Clients: ${ROLE_HINTS.client} Pick one when you make a project in a category for clients, like Freelance.` },
    team: { message: "No team members yet", hint: `Team: ${ROLE_HINTS.team} Type @name in quick capture to add one.` },
    other: { message: "No one here yet", hint: `Other: ${ROLE_HINTS.other}` },
  };

  let people = $state<Client[]>([]);
  let loaded = $state(false);
  let search = $state("");

  let tab = $derived<Tab>(ROLES.find((r) => r === page.url.searchParams.get("role")) ?? "all");

  function setTab(next: Tab) {
    const url = next === "all" ? "/network" : `/network?role=${next}`;
    goto(url, { replaceState: true, keepFocus: true, noScroll: true });
  }

  let tabs = $derived(
    (["all", ...ROLES] as Tab[]).map((value) => ({
      value,
      label: TAB_LABELS[value],
      count: value === "all" ? people.length : people.filter((p) => p.role === value).length,
    }))
  );

  let shown = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return people.filter(
      (p) => (tab === "all" || p.role === tab) && (!q || [p.name, p.email, p.phone].some((v) => v.toLowerCase().includes(q)))
    );
  });

  let formOpen = $state(false);
  let editing = $state<Client | null>(null);
  let draft = $state<ClientInput>(emptyClient());
  let toDelete = $state<Client | null>(null);

  async function load() {
    people = await getClients();
    loaded = true;
  }

  onMount(load);
  // Quick capture's @name can add people while the page is open.
  onDataChanged(load);

  function openNew() {
    editing = null;
    draft = emptyClient(tab === "all" ? "team" : tab);
    formOpen = true;
  }

  function openEdit(person: Client) {
    editing = person;
    draft = { name: person.name, role: person.role, email: person.email, phone: person.phone };
    formOpen = true;
  }

  async function save() {
    if (!draft.name.trim()) return;
    if (editing === null) await addClient(draft);
    else await updateClient(editing.id, draft);
    toast.success(editing === null ? `“${draft.name.trim()}” added to your Network` : "Saved");
    formOpen = false;
    await load();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    await deleteClient(toDelete.id);
    toast.success(`“${toDelete.name}” deleted`);
    toDelete = null;
    await load();
  }

  async function email(address: string) {
    try {
      await openUrl(`mailto:${address}`);
    } catch (e) {
      toast.error("Couldn't open your email app", e);
    }
  }

  useShortcuts({ n: openNew });
</script>

<PageHeader narrow title="Network" subtitle="Your clients, your team and anyone else you work with. Put them on tasks to find what's with whom.">
  {#snippet actions()}
    <button type="button" class="btn btn-primary btn-lg" onclick={openNew} title="{NEW_LABELS[tab]} (N)">
      <Icon name="plus" size={18} />{NEW_LABELS[tab]}
    </button>
  {/snippet}
</PageHeader>

<div class="page page-narrow space-y-4 pt-5 pb-12">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <FilterPills options={tabs} value={tab} onchange={setTab} label="Show" />
    <input class="input h-9 w-full py-0 sm:w-60" type="search" bind:value={search} placeholder="Search name, email or phone" aria-label="Search your Network" />
  </div>

  <div class="card divide-y divide-line">
    {#if !loaded}
      <Skeleton variant="person" />
    {:else}
      {#each shown as person (person.id)}
        <!-- The whole row opens the person (the name's link stretches over it); the buttons sit above it. -->
        <div
          class="group relative list-row py-3.5 has-[[data-row-link]:focus-visible]:bg-hover has-[[data-row-link]:focus-visible]:shadow-[inset_2px_0_0_var(--accent)]"
        >
          <span class="grid size-9.5 shrink-0 place-items-center rounded-full bg-selected font-semibold text-fg" aria-hidden="true">
            {person.name.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <a
            href="/network/{person.id}"
            class="min-w-0 flex-1 text-left outline-none after:absolute after:inset-0"
            title="Open {person.name}: tasks, projects and notes"
            data-row-link
          >
            <p class="flex items-center gap-2 font-medium text-strong">
              <span class="truncate">{person.name}</span>
              {#if tab === "all"}<RoleBadge role={person.role} />{/if}
            </p>
            <p class="truncate text-xs text-faint">
              {[person.email, person.phone].filter(Boolean).join(" · ") || "No email or phone"}
            </p>
          </a>
          <div class="relative hidden shrink-0 text-right text-xs text-muted tabular-nums sm:block">
            {#if person.role === "client" || person.project_count > 0}
              <a
                href="/projects?client={person.id}"
                class="block transition-colors duration-150 hover:text-strong"
                title="Show {person.name}'s projects"
              >
                {plural(person.project_count, "project")}
              </a>
            {/if}
            <p>{person.open_task_count > 0 ? plural(person.open_task_count, "open task") : "No open tasks"}</p>
          </div>
          <!-- An empty slot without an email, so every row's counts line up. -->
          {#if person.email}
            <button
              type="button"
              class="icon-btn relative"
              aria-label="Email {person.name}"
              title="Email {person.email}"
              onclick={() => email(person.email)}
            >
              <Icon name="mail" size={16} />
            </button>
          {:else}
            <span class="size-7 shrink-0" aria-hidden="true"></span>
          {/if}
          <div class="reveal relative flex shrink-0 gap-0.5">
            <button type="button" class="icon-btn" aria-label="Edit {person.name}" title="Edit" onclick={() => openEdit(person)}>
              <Icon name="edit" size={16} />
            </button>
            <button
              type="button"
              class="icon-btn icon-btn-danger"
              aria-label="Delete {person.name}"
              title="Delete"
              onclick={() => (toDelete = person)}
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      {:else}
        {#if search.trim()}
          <EmptyState icon="search" compact message="No one matches “{search.trim()}”" action={{ label: "Clear search", onclick: () => (search = "") }} />
        {:else}
          <EmptyState
            icon="clients"
            message={EMPTY[tab].message}
            hint={EMPTY[tab].hint}
            action={{ label: NEW_LABELS[tab], icon: "plus", primary: true, onclick: openNew }}
          />
        {/if}
      {/each}
    {/if}
  </div>
</div>

<Modal
  open={formOpen}
  title={editing === null ? NEW_LABELS[tab] : `Edit ${editing.name}`}
  submitLabel={editing === null ? "Add" : "Save"}
  onclose={() => (formOpen = false)}
  onsubmit={save}
  ondelete={editing === null
    ? undefined
    : () => {
        formOpen = false;
        toDelete = editing;
      }}
  deleteLabel="Delete"
>
  <PersonForm bind:values={draft} projectCount={editing?.project_count ?? 0} />
</Modal>

<Modal
  open={toDelete !== null}
  title="Delete {toDelete?.name ?? ''}?"
  submitLabel="Delete"
  danger
  onclose={() => (toDelete = null)}
  onsubmit={confirmDelete}
>
  {#if toDelete}
    <p class="text-sm text-fg">
      Delete <span class="font-medium text-strong">{toDelete.name}</span> from your Network? {personDeleteWarning(toDelete)}
    </p>
    {#if toDelete.project_count}
      <p class="text-xs text-faint">This can't be undone, except by restoring a backup (Settings → Data and backup).</p>
    {/if}
  {/if}
</Modal>
