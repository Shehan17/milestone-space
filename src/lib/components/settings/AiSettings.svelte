<!--
  Settings → AI access: the main switch, how to connect an AI app, a table of what AI apps may see, change and delete
  through the MCP helper (src-tauri/src/mcp.rs), and what they changed lately.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import Icon from "$lib/components/Icon.svelte";
  import { aiChanges, markAiChangesSeen, undoAiChange } from "$lib/aiActivity.svelte";
  import { AI_ACTIONS, AI_PERMISSION_ROWS, NEEDS_SEE, type AiPermission } from "$lib/aiPermissions";
  import FilterPills from "$lib/components/FilterPills.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { formatDateTime } from "$lib/dates";
  import { settings } from "$lib/settings.svelte";
  import { toast } from "$lib/toast.svelte";
  import SettingBlock from "./SettingBlock.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  const isOn = (id: AiPermission) => settings.ai_permissions.includes(id);

  /** Some do nothing without See (NEEDS_SEE), so those turn it on with them, and off again takes them along. */
  function set(id: AiPermission, on: boolean) {
    const needed = NEEDS_SEE[id];
    const others = settings.ai_permissions.filter((p) => p !== id && p !== needed && (on || NEEDS_SEE[p] !== id));
    const keepNeeded = needed && (on || isOn(needed)) ? [needed] : [];
    settings.ai_permissions = [...others, ...keepNeeded, ...(on ? [id] : [])];
  }

  /** The delete switch waiting for a yes, and what it deletes. */
  let confirming = $state<{ id: AiPermission; label: string } | null>(null);

  function toggle(event: Event & { currentTarget: HTMLInputElement }, id: AiPermission, label: string) {
    const on = event.currentTarget.checked;
    if (on && id.startsWith("delete_")) {
      event.currentTarget.checked = false;
      confirming = { id, label };
    } else set(id, on);
  }

  function confirmDelete() {
    if (confirming) set(confirming.id, true);
    confirming = null;
  }

  let riskyMix = $derived(
    settings.ai_enabled &&
      (isOn("see_notes") || isOn("see_links")) &&
      settings.ai_permissions.some((id) => id.startsWith("delete_"))
  );

  // The dev build is a server of its own, so both can be connected.
  const NAME = import.meta.env.DEV ? "milestonespace-dev" : "milestonespace";

  const FEW = 5;
  let changes = $derived(aiChanges());
  let showAll = $state(false);

  /** The Review button of the "AI made 8 changes" toast links here with #ai-changes. */
  let changesCard = $state<HTMLElement>();
  $effect(() => {
    if (page.url.hash === "#ai-changes") changesCard?.scrollIntoView({ block: "start" });
  });

  /** The list counts as seen once it's on screen with the window in front: Settings may be left open in the tray. */
  let changesVisible = $state(false);
  let focused = $state(document.hasFocus());
  $effect(() => {
    if (!changesCard) return;
    const observer = new IntersectionObserver(([card]) => (changesVisible = card.isIntersecting));
    observer.observe(changesCard);
    return () => {
      observer.disconnect();
      changesVisible = false;
    };
  });
  $effect(() => {
    if (changesVisible && focused && changes.some((c) => !c.seen)) markAiChangesSeen();
  });

  /** Why AI apps can't connect; Rust keeps trying (mcp.rs). */
  let listenerError = $state<string | null>(null);
  onMount(() => {
    const unlisten = listen<string | null>("ai-listener", ({ payload }) => (listenerError = payload));
    unlisten.then(async () => (listenerError = await invoke<string | null>("ai_listener_error")));
    return () => {
      unlisten.then((stop) => stop());
    };
  });

  let path = $state("");
  /** The apps whose own command is on this computer, so Connect can run it (src-tauri/src/connect.rs). */
  let connectable = $state<string[]>([]);
  let connecting = $state<string | null>(null);
  let connected = $state<string[]>([]);

  const findApps = async () => (connectable = await invoke<string[]>("ai_connectable"));
  onMount(async () => {
    await findApps();
    path = await invoke<string>("ai_helper_path");
  });

  async function connectApp(id: string, label: string) {
    connecting = id;
    try {
      await invoke("ai_connect", { app: id });
      connected = [...connected, id];
      toast.success(settings.ai_enabled ? `Connected. Restart ${label} to use it.` : "Connected. Now turn on Allow AI apps.");
    } catch (error) {
      toast.error(`Couldn't connect ${label}: ${error}`);
    } finally {
      connecting = null;
    }
  }

  /** With the args on one line, so it stays short. */
  const json = (value: unknown) => JSON.stringify(value, null, 2).replace(/\[\s+"mcp"\s+\]/, '["mcp"]');
  let config = $derived(json({ mcpServers: { [NAME]: { command: path, args: ["mcp"] } } }));

  interface Step {
    label: string;
    /** Its id in connect.rs, if it has a command Connect can run. */
    connect?: string;
    /** What to do with the copied text. */
    how: string;
    /** Shown instead of `how` next to Connect. */
    note?: string;
    text: string;
  }
  const TERMINAL = "Not found on this PC. Run the command in a terminal.";

  /** Each app's own way to add a server on this computer, from its documentation (December 2026). */
  let apps = $derived<{ value: string; label: string; steps: Step[] }[]>([
    {
      value: "claude",
      label: "Claude",
      steps: [
        { label: "Claude Code", connect: "claude", how: TERMINAL, text: `claude mcp add --scope user ${NAME} "${path}" mcp` },
        { label: "Claude Desktop", how: "Add to the file in Settings › Developer › Edit Config, then restart it.", text: config },
      ],
    },
    {
      value: "openai",
      label: "Codex and ChatGPT",
      steps: [
        {
          label: "Codex",
          connect: "codex",
          how: TERMINAL,
          note: "Connects the ChatGPT desktop app too.",
          text: `codex mcp add ${NAME} -- "${path}" mcp`,
        },
        { label: "ChatGPT desktop app", how: "Settings › MCP servers › Add server › STDIO. Paste as the command, with the argument mcp.", text: path },
      ],
    },
    {
      value: "opencode",
      label: "OpenCode",
      steps: [{ label: "OpenCode", connect: "opencode", how: TERMINAL, text: `opencode mcp add ${NAME} --global -- "${path}" mcp` }],
    },
    {
      value: "antigravity",
      label: "Antigravity",
      steps: [
        { label: "Antigravity CLI", connect: "antigravity", how: TERMINAL, text: `agy mcp add ${NAME} "${path}" mcp` },
        { label: "Antigravity app", how: "Add to .gemini\\config\\mcp_config.json in your user folder.", text: config },
      ],
    },
    {
      value: "cursor",
      label: "Cursor (Grok Build)",
      steps: [{ label: "Cursor", how: "Add to .cursor\\mcp.json in your user folder.", text: config }],
    },
    {
      value: "vscode",
      label: "VS Code",
      steps: [
        {
          label: "VS Code",
          connect: "vscode",
          how: "Press Ctrl+Shift+P, choose MCP: Open User Configuration and add it there.",
          text: json({ servers: { [NAME]: { type: "stdio", command: path, args: ["mcp"] } } }),
        },
      ],
    },
    { value: "other", label: "Other", steps: [{ label: "Other apps", how: "Add to the app's MCP settings.", text: config }] },
  ]);
  let app = $state("claude");
  let steps = $derived(apps.find((a) => a.value === app)!.steps);

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    toast.success("Copied");
  }
</script>

<!-- An app may have been installed meanwhile. -->
<svelte:window
  onfocus={() => {
    focused = true;
    findApps();
  }}
  onblur={() => (focused = false)}
/>

<SettingsCard>
  <SettingRow
    toggle
    label="Allow AI apps"
    description="Like ChatGPT and Claude, over MCP. What they read goes to the company behind them."
    keywords="mcp claude assistant chatgpt codex read write privacy"
  >
    <input type="checkbox" class="switch" bind:checked={settings.ai_enabled} />
  </SettingRow>
  <SettingRow
    toggle
    disabled={!settings.ai_enabled}
    label="Tell me when something is deleted"
    description="A Windows notification while MilestoneSpace isn't in front. Not in quiet hours."
    keywords="ai mcp notification alert delete tray"
  >
    <input type="checkbox" class="switch" bind:checked={settings.ai_notify_deletes} disabled={!settings.ai_enabled} />
  </SettingRow>
</SettingsCard>

{#if listenerError && settings.ai_enabled}
  <SettingsCard tone="danger">
    <SettingRow
      label="AI apps can't connect right now"
      description="MilestoneSpace keeps trying. If this stays, restart it. ({listenerError})"
      keywords="ai mcp error connection"
    />
  </SettingsCard>
{/if}

<!-- The keywords name every app, so a search finds this card whichever one is picked. -->
{#snippet connect(keywords: string)}
  <SettingBlock label="Connect an AI app" {keywords}>
    <div class="px-5 py-4"><FilterPills options={apps} bind:value={app} label="AI app" /></div>
  </SettingBlock>
  {#each steps as step (step.label)}
    {@const id = step.connect && connectable.includes(step.connect) ? step.connect : null}
    <SettingRow label={step.label} description={!path ? undefined : id ? step.note : step.how} {keywords}>
      {#if id}
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          aria-label="Connect {step.label}"
          disabled={connecting !== null}
          onclick={() => connectApp(id, step.label)}
        >
          {connecting === id ? "Connecting…" : connected.includes(id) ? "Connected" : "Connect"}
        </button>
        <button type="button" class="icon-btn" title="Copy instead" aria-label="Copy for {step.label}" onclick={() => copy(step.text)}>
          <Icon name="copy" size={14} />
        </button>
      {:else}
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          disabled={!path}
          aria-label="Copy for {step.label}"
          onclick={() => copy(step.text)}
        >
          <Icon name="copy" size={14} />Copy
        </button>
      {/if}
      {#snippet below()}
        {#if path}
          <pre
            class="rounded-control border border-line bg-canvas px-3 py-2 font-mono text-2xs whitespace-pre-wrap text-muted select-text wrap-anywhere">{step.text}</pre>
        {/if}
      {/snippet}
    </SettingRow>
  {/each}
{/snippet}

<SettingsCard title="Connect an AI app" icon="link" description="Works while MilestoneSpace is running.">
  {@render connect(
    "mcp setup guide command config json claude code desktop codex chatgpt openai opencode antigravity google gemini cursor grok build vs code copilot"
  )}
</SettingsCard>

<!-- The header's column names and each row's switches share these widths. -->
{#snippet columns()}
  <div class="grid w-48 grid-cols-3 justify-items-center text-xs font-medium text-muted" aria-hidden="true">
    {#each AI_ACTIONS as action (action.id)}<span>{action.label}</span>{/each}
  </div>
{/snippet}

<SettingsCard title="Permissions" icon="bot" actions={columns}>
  {#each AI_PERMISSION_ROWS as row (row.label)}
    <SettingBlock label={row.label} keywords="mcp claude ai permission privacy see read change write edit delete {row.keywords}">
      <!-- Not a SettingRow: that one puts the switches under the label when space is short, away from their column names. -->
      <div class="flex items-center justify-between gap-3 px-5 py-3.5 {settings.ai_enabled ? '' : 'opacity-50'}">
        <p class="min-w-0 text-sm font-medium text-strong">{row.label}</p>
        <div class="grid w-48 shrink-0 grid-cols-3 items-center justify-items-center">
          {#each AI_ACTIONS as action (action.id)}
            {@const id = row[action.id]}
            {#if id === "always"}
              <span class="text-xs text-muted">Always</span>
            {:else}
              <input
                type="checkbox"
                class="switch"
                aria-label="{action.label}: {row.label}"
                checked={isOn(id)}
                disabled={!settings.ai_enabled}
                onchange={(event) => toggle(event, id, row.label)}
              />
            {/if}
          {/each}
        </div>
      </div>
    </SettingBlock>
  {/each}
  <SettingBlock label="Never shared" keywords="mcp ai privacy people emails phone notes folders details warning delete">
    <div class="space-y-2 px-5 py-3.5 text-xs text-muted">
      <p>Never shared: people and notes about them, project details, folder paths. Some AI apps need a reconnect after a change here.</p>
      {#if riskyMix}
        <p class="flex gap-2 text-fg">
          <span class="text-danger"><Icon name="alert" size={16} /></span>
          With Delete on, text pasted into notes or links could trick an AI into deleting things.
        </p>
      {/if}
    </div>
  </SettingBlock>
</SettingsCard>

{#if changes.length > 0}
  {#snippet more()}
    <button type="button" class="btn btn-ghost btn-sm" onclick={() => (showAll = !showAll)}>
      {showAll ? "Show fewer" : `Show all ${changes.length}`}
    </button>
  {/snippet}
  <div bind:this={changesCard} class="scroll-mt-5">
    <SettingsCard
      title="Recent AI changes"
      icon="rotate-ccw"
      description="The last 200. Undo works until you quit."
      actions={changes.length > FEW ? more : undefined}
    >
      {#each showAll ? changes : changes.slice(0, FEW) as change (change.id)}
        <SettingRow label={change.message} description={formatDateTime(change.at)} keywords="undo history activity log">
          {#if change.undone}
            <span class="text-xs text-muted">Undone</span>
          {:else if change.canUndo}
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              aria-label="Undo: {change.message}"
              onclick={() => undoAiChange(change.id)}
            >
              Undo
            </button>
          {/if}
        </SettingRow>
      {/each}
    </SettingsCard>
  </div>
{/if}

<Modal
  open={confirming !== null}
  title="Let AI apps delete {confirming?.label.toLowerCase()}?"
  submitLabel="Allow"
  danger
  onclose={() => (confirming = null)}
  onsubmit={confirmDelete}
>
  <p class="text-sm text-fg">
    {#if confirming?.id === "delete_projects"}A project goes with everything in it, after a backup.{/if}
    You can undo a delete under Recent AI changes until you quit. After that, only a backup brings it back.
  </p>
</Modal>
