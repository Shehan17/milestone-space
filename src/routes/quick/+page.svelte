<!--
  The quick capture box: its own small window, opened from anywhere with the global shortcut
  (src-tauri/src/lib.rs). Enter saves and clears the field, so you can add more; "Added to …" shows in the
  bottom bar for a moment. Esc or clicking elsewhere hides it and keeps what was typed for next time. Like the New dialog,
  ← / → pick what to add (Inbox, a project task, Today, General), ↑ / ↓ the task's project and Shift+↑ / ↓ its milestone.
  Scrolling over the field does the same as ↑ / ↓ (Shift+scroll: the milestone). After General, ← / → also stop on
  Open MilestoneSpace: then Enter opens the main window instead of saving. In a task, @name puts a person on it
  (Tab completes the name; a new name joins your Team in the Network), see people.ts.
-->
<script lang="ts">
  import { onMount, tick } from "svelte";
  import { fade } from "svelte/transition";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import FilterPills from "$lib/components/FilterPills.svelte";
  import Icon, { type IconName } from "$lib/components/Icon.svelte";
  import ProjectDot from "$lib/components/ProjectDot.svelte";
  import { defaultProjectId, emptyTask, rememberProject } from "$lib/components/TaskForm.svelte";
  import { extractTags, tagCompleter, tagHint } from "$lib/people";
  import { todayString } from "$lib/dates";
  import { addInboxItem, addTask, getClients, getMilestones, getProjects } from "$lib/db";
  import { notifyInboxChanged } from "$lib/inbox.svelte";
  import {
    KIND_LABELS,
    kindStep,
    milestoneStep,
    notifyDataChangedEverywhere,
    picksProject,
    projectChoices,
    projectStep,
    rememberCapture,
    stepIn,
    wheelStepper,
    type QuickAddKind,
  } from "$lib/quickadd.svelte";
  import { ms } from "$lib/motion";
  import { isArchived } from "$lib/settings.svelte";
  import { hideQuickCapture, openInMain } from "$lib/system";
  import { MISC_LABEL, type Client, type Milestone, type Project } from "$lib/types";
  import { windowEdge } from "$lib/windowEdge.svelte";

  const appWindow = getCurrentWindow();

  /** How long "Added to …" shows in the bottom bar. */
  const CONFIRM_MS = 2500;

  type CaptureKind = Exclude<QuickAddKind, "project">;
  /** In ← / → order. A new project is made in the main window. */
  const KINDS: { value: CaptureKind; label: string; icon: IconName }[] = [
    { value: "idea", label: KIND_LABELS.idea, icon: "inbox" },
    { value: "task", label: KIND_LABELS.task, icon: "tasks" },
    { value: "today", label: KIND_LABELS.today, icon: "sun" },
    { value: "misc", label: KIND_LABELS.misc, icon: "shapes" },
  ];

  let text = $state("");
  let error = $state("");
  /** While a save is running: Enter again does nothing. */
  let saving = false;
  let projects = $state<Project[]>([]);
  let milestones = $state<Milestone[]>([]);
  /** For @name: your Network. */
  let people = $state<Client[]>([]);
  /** Where the caret is in the field, for the @name hint. */
  let caret = $state(0);
  const completer = tagCompleter();
  // What Enter adds, and the task's project (null: Misc) and milestone. Kept while the window is hidden.
  let kind = $state<CaptureKind>("idea");
  let projectId = $state<number | null>(null);
  let milestoneId = $state<number | null>(null);
  let loaded = false;

  /** ← / → also stop on the Open MilestoneSpace button, after Misc. Picked, Enter opens the app (the kind stays as it was). */
  let openPicked = $state(false);
  type Stop = CaptureKind | "open";
  const STOPS: Stop[] = [...KINDS.map((k) => k.value), "open"];
  let stop = $derived<Stop>(openPicked ? "open" : kind);

  let projectIds = $derived(projectChoices(kind, projects));
  let project = $derived(projects.find((p) => p.id === projectId));
  // Open milestones only: a new task rarely belongs under a finished one.
  let projectMilestones = $derived(milestones.filter((m) => m.project_id === projectId && !m.is_done));
  let milestone = $derived(projectMilestones.find((m) => m.id === milestoneId));
  /** The project choice shows (and ↑ / ↓ and the wheel change it); then the milestone too, for a project task. */
  let showsProject = $derived(!openPicked && picksProject(kind));
  let showsMilestone = $derived(showsProject && kind === "task" && projectMilestones.length > 0);
  let isTask = $derived(kind !== "idea");
  /** Typing an @name in a task: who Tab would pick, or a new contact. */
  let hint = $derived(isTask && !openPicked ? tagHint(text, caret, people) : null);
  let icon = $derived<IconName>(openPicked ? "external" : (KINDS.find((k) => k.value === kind)?.icon ?? "inbox"));
  let fieldLabel = $derived(
    openPicked
      ? "Press Enter to open MilestoneSpace"
      : kind === "idea"
        ? "Idea or task for the Inbox"
        : kind === "misc"
          ? "General task"
          : kind === "today"
            ? "Task for today"
            : "Project task"
  );
  /** Where the last save went, shown in the bottom bar for CONFIRM_MS ("" when not shown). */
  let addedTo = $state("");
  let input = $state<HTMLInputElement>();
  let confirmTimer: ReturnType<typeof setTimeout> | undefined;
  let focusTimers: ReturnType<typeof setTimeout>[] = [];

  /** When focusInput() tries again: WebView2 sometimes gets the keyboard a moment after the window is shown. */
  const FOCUS_RETRY_MS = [50, 150, 300];

  /** Focuses the text field now and a few times shortly after (unless a pill or chip has been focused since). */
  function focusInput() {
    focusTimers.forEach(clearTimeout);
    input?.focus();
    focusTimers = FOCUS_RETRY_MS.map((ms) =>
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || active === document.body || active === input) input?.focus();
      }, ms),
    );
  }

  // Fresh each time it's shown: projects and milestones may have changed since.
  async function loadData() {
    const [allProjects, allMilestones, allPeople] = await Promise.all([getProjects(), getMilestones(), getClients()]);
    people = allPeople;
    projects = allProjects.filter((p) => p.status !== "completed" && !isArchived(p));
    milestones = allMilestones.filter((m) => projects.some((p) => p.id === m.project_id));
    if (!loaded) projectId = defaultProjectId(projects);
    else if (projectId !== null && !projects.some((p) => p.id === projectId)) projectId = null;
    if (milestoneId !== null && !milestones.some((m) => m.id === milestoneId && m.project_id === projectId && !m.is_done))
      milestoneId = null;
    loaded = true;
    fitProject();
  }

  /** A project task needs a project, not Misc. */
  function fitProject() {
    if (kind === "task" && projectId === null) projectId = projects[0]?.id ?? null;
  }

  /**
   * How long the box waits after losing the focus before it hides. On Windows the focus events come from WebView2,
   * and giving the box the keyboard (focus_quick in lib.rs) can take the focus out of WebView2 and straight back:
   * hiding at once closed the box as soon as it opened.
   */
  const HIDE_AFTER_BLUR_MS = 200;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    focusInput();
    loadData();
    // Shown again: focus the box. Lost focus (clicked elsewhere): get out of the way, unless it comes right back.
    const unlisten = appWindow.onFocusChanged(async ({ payload: focused }) => {
      clearTimeout(hideTimer);
      if (focused) {
        clearTimeout(confirmTimer);
        addedTo = "";
        // Opens on what to add, never on Open MilestoneSpace.
        openPicked = false;
        focusInput();
        await loadData();
      } else {
        hideTimer = setTimeout(hideQuickCapture, HIDE_AFTER_BLUR_MS);
      }
    });
    return () => {
      clearTimeout(confirmTimer);
      clearTimeout(hideTimer);
      focusTimers.forEach(clearTimeout);
      unlisten.then((stop) => stop());
    };
  });

  /** The main window takes the focus, so this box hides itself as usual (and keeps what was typed). */
  function openApp() {
    openPicked = false;
    openInMain("/").catch((e) => (error = String(e)));
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (openPicked) {
      openApp();
      return;
    }
    if (!text.trim() || saving) return;
    // A task's @names become its people.
    const { title, mentions } = extractTags(text, people);
    if (isTask && !title) {
      error = "Add what the task is, as well as the names.";
      return;
    }
    saving = true;
    let to: string;
    try {
      if (kind === "today") {
        await addTask(emptyTask(projectId, { title, mentions }), todayString());
        rememberProject(projectId);
        to = project ? `${project.name} and Today` : "Today";
      } else if (kind === "task") {
        if (!project) {
          error = `No active projects yet. Pick ${MISC_LABEL}, or create a project in the app.`;
          return;
        }
        const milestone_id = projectMilestones.some((m) => m.id === milestoneId) ? milestoneId : null;
        await addTask(emptyTask(project.id, { title, milestone_id, mentions }));
        rememberProject(project.id);
        to = project.name;
      } else if (kind === "misc") {
        await addTask(emptyTask(null, { title, mentions }));
        to = MISC_LABEL;
      } else {
        await addInboxItem(text);
        rememberCapture();
        to = "Inbox";
      }
      if (isTask && mentions.length > 0) {
        to += ` with ${mentions.map((m) => m.name).join(", ")}`;
        // New names are in the Network now.
        if (mentions.some((m) => m.client_id === null)) people = await getClients();
      }
      text = "";
      caret = 0;
      error = "";
      addedTo = to;
      clearTimeout(confirmTimer);
      confirmTimer = setTimeout(() => (addedTo = ""), CONFIRM_MS);
      input?.focus();
      await (isTask ? notifyDataChangedEverywhere() : notifyInboxChanged());
    } catch (e) {
      error = String(e);
    } finally {
      saving = false;
    }
  }

  function trackCaret() {
    caret = input?.selectionStart ?? text.length;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      hideQuickCapture();
    }
  }

  function setKind(next: CaptureKind) {
    kind = next;
    error = "";
    milestoneId = null;
    fitProject();
  }

  /** A pill, or Open MilestoneSpace (← / → only). */
  function pick(next: Stop) {
    openPicked = next === "open";
    if (next === "open") error = "";
    else setKind(next);
  }

  function changeProject(by: number) {
    if (projectIds.length === 0) return;
    const next = stepIn(projectIds, projectId, by);
    if (next !== projectId) milestoneId = null;
    projectId = next;
    input?.focus();
  }

  function changeMilestone(by: number) {
    if (projectMilestones.length === 0) return;
    // "No milestone" is one of the stops, so a milestone picked by mistake can be cleared.
    milestoneId = stepIn([null, ...projectMilestones.map((m) => m.id)], milestoneId, by);
    input?.focus();
  }

  // In the text field: ← / → what to add (or Open MilestoneSpace), ↑ / ↓ the project, Shift+↑ / ↓ its milestone,
  // Tab the @name being typed.
  function oninputkeydown(event: KeyboardEvent) {
    if (event.key === "Tab" && !event.shiftKey && isTask && !openPicked && input) {
      const done = completer.complete(text, input.selectionStart ?? text.length, people);
      if (done) {
        event.preventDefault();
        text = done.text;
        caret = done.caret;
        tick().then(() => input?.setSelectionRange(done.caret, done.caret));
        return;
      }
    }
    const by = kindStep(event);
    if (by) {
      pick(stepIn(STOPS, stop, by));
      return;
    }
    if (showsProject && projectIds.length > 0) {
      const step = projectStep(event);
      if (step) {
        changeProject(step);
        return;
      }
    }
    if (showsMilestone) {
      const step = milestoneStep(event);
      if (step) changeMilestone(step);
    }
  }

  const wheelStep = wheelStepper();

  // Scrolling over the field: the project, or with Shift its milestone (like ↑ / ↓ and Shift+↑ / ↓).
  function onfieldwheel(event: WheelEvent) {
    const step = wheelStep(event);
    if (!step) return;
    if (event.shiftKey) {
      if (showsMilestone) changeMilestone(step);
    } else if (showsProject) {
      changeProject(step);
    }
  }
</script>

<!-- focus: the webview itself got the keyboard, which can come a moment after the window shows. -->
<svelte:window {onkeydown} onfocus={focusInput} />

<form class="flex h-screen flex-col overflow-hidden bg-raised {windowEdge.native ? '' : 'border border-line-strong'}" onsubmit={save}>
  <!-- The window (lib.rs) is sized to fit this: 12px above the pills, 20px below the field. -->
  <div class="flex flex-1 flex-col justify-center gap-2.5 px-5 pt-3 pb-5">
    <div class="flex items-center gap-2">
      <div class="min-w-0 flex-1">
        <!-- No pill is chosen while Open MilestoneSpace is. -->
        <FilterPills
          options={KINDS}
          value={stop}
          onchange={(next) => {
            pick(next);
            input?.focus();
          }}
          label="What to add"
        />
      </div>
      <!-- Round like the pills next to it; picked with ← / →, it looks like a chosen one. -->
      <button
        type="button"
        class="icon-btn size-9 rounded-full border {openPicked
          ? 'border-accent bg-accent/12 text-accent-text-strong hover:bg-accent/18 hover:text-accent-text-strong'
          : 'border-line hover:border-line-strong'}"
        aria-label="Open MilestoneSpace"
        title="Open MilestoneSpace"
        onclick={openApp}
      >
        <Icon name="external" size={15} />
      </button>
    </div>
    <!-- Tall enough for the project and milestone stacked, so the field doesn't move when the milestone comes and goes. -->
    <div class="flex min-h-12 items-center gap-3" onwheel={onfieldwheel}>
      <span class="text-accent-text"><Icon name={icon} size={18} /></span>
      <input
        bind:this={input}
        bind:value={text}
        class="min-w-0 flex-1 bg-transparent text-lg text-strong outline-none placeholder:text-faint"
        placeholder={openPicked ? "Press Enter to open MilestoneSpace" : isTask ? "Add a task…" : "Capture an idea or task…"}
        aria-label={fieldLabel}
        autocomplete="off"
        spellcheck="false"
        onkeydown={oninputkeydown}
        oninput={trackCaret}
        onkeyup={trackCaret}
        onclick={trackCaret}
      />
      {#if showsProject}
        <!-- The milestone goes under the project, both as wide as the wider one. -->
        <div class="flex max-w-40 shrink-0 flex-col gap-1">
          {#if projectIds.length > 0}
            <button
              type="button"
              class="chip chip-on flex items-center gap-1.5 text-2xs"
              title="Project (↑ / ↓, scroll or click to change)"
              aria-live="polite"
              onclick={() => changeProject(1)}
            >
              {#if project}
                <ProjectDot color={project.color} />
                <span class="truncate">{project.name}</span>
              {:else}
                <Icon name="shapes" size={12} />{MISC_LABEL}
              {/if}
            </button>
          {:else}
            <span class="text-2xs text-faint">No active projects</span>
          {/if}
          {#if showsMilestone}
            <button
              type="button"
              class="chip flex items-center gap-1.5 text-2xs {milestoneId !== null ? 'chip-on' : ''}"
              title="Milestone (Shift+↑ / ↓, Shift+scroll or click to change)"
              aria-live="polite"
              onclick={() => changeMilestone(1)}
            >
              <Icon name="flag" size={12} />
              <span class="truncate">{milestone?.title ?? "No milestone"}</span>
            </button>
          {/if}
        </div>
      {/if}
    </div>
  </div>
  <!-- The bottom bar: the same height whether it shows an error, "Added to …" or the keys. Each fades in. -->
  {#if error}
    <p class="flex h-8 items-center border-t border-line bg-chrome px-5 text-2xs text-danger" title={error} in:fade={{ duration: ms() }}><span class="truncate">{error}</span></p>
  {:else if hint}
    <!-- Typing an @name: what Tab picks, or the new Team member it makes on Enter. -->
    <p class="flex h-8 items-center gap-2 overflow-hidden border-t border-line bg-chrome px-5 text-2xs whitespace-nowrap text-muted" aria-live="polite" in:fade={{ duration: ms() }}>
      {#if hint.matches.length > 0}
        <kbd class="kbd kbd-sm">Tab</kbd>
        <span class="inline-flex min-w-0 items-center gap-1.5 text-strong"><Icon name="user" size={12} /><span class="truncate">{hint.matches[0].name}</span></span>
        {#if hint.matches.length > 1}<span class="truncate text-faint">or {hint.matches.slice(1, 3).map((c) => c.name).join(", ")}</span>{/if}
      {:else if hint.query.trim()}
        <Icon name="plus" size={12} /><span class="truncate">New team member “{hint.query.trim()}”, saved with the task</span>
      {:else}
        <span class="truncate">Type a name to put someone on the task</span>
      {/if}
    </p>
  {:else if addedTo}
    <p class="flex h-8 items-center gap-1.5 overflow-hidden border-t border-line bg-chrome px-5 text-2xs whitespace-nowrap text-success" role="status" in:fade={{ duration: ms() }}>
      <Icon name="check-circle" size={13} /><span class="truncate">Added to {addedTo}. Type the next one, or Esc to close.</span>
    </p>
  {:else}
    <p class="flex h-8 items-center gap-2.5 overflow-hidden border-t border-line bg-chrome px-5 text-2xs whitespace-nowrap text-faint" in:fade={{ duration: ms() }}>
      <span class="inline-flex items-center gap-1.5"
        ><kbd class="kbd kbd-sm">Enter</kbd> {openPicked ? "open MilestoneSpace" : isTask ? "add task" : "save to Inbox"}</span
      >
      <span>·</span>
      <span class="inline-flex items-center gap-1.5"><span class="inline-flex gap-0.5"><kbd class="kbd kbd-sm">←</kbd><kbd class="kbd kbd-sm">→</kbd></span> what</span>
      {#if showsProject}
        <span>·</span>
        <span class="inline-flex items-center gap-1.5"><span class="inline-flex gap-0.5"><kbd class="kbd kbd-sm">↑</kbd><kbd class="kbd kbd-sm">↓</kbd></span> project</span>
      {/if}
      {#if showsMilestone}
        <span>·</span>
        <span class="inline-flex items-center gap-1.5"
          ><kbd class="kbd kbd-sm">Shift</kbd>+<span class="inline-flex gap-0.5"><kbd class="kbd kbd-sm">↑</kbd><kbd class="kbd kbd-sm">↓</kbd></span> milestone</span
        >
      {/if}
      <span class="ml-auto inline-flex items-center gap-1.5"><kbd class="kbd kbd-sm">Esc</kbd> close</span>
    </p>
  {/if}
</form>
