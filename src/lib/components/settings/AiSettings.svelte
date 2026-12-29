<!--
  Settings → AI access: what AI apps may do through the MCP helper (src-tauri/src/mcp.rs), what they changed since the
  app started, and how to connect one.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { aiChanges, undoAiChange } from "$lib/aiActivity.svelte";
  import { formatDateTime } from "$lib/dates";
  import { settings, type AiAccess } from "$lib/settings.svelte";
  import { toast } from "$lib/toast.svelte";
  import SettingBlock from "./SettingBlock.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  const DESCRIPTIONS: Record<AiAccess, string> = {
    off: "AI apps can't see or change anything.",
    read: "They can list your projects, milestones, tasks and Inbox ideas.",
    write: "They can also add and edit projects, milestones and tasks, mark them as done, and add and sort Inbox ideas.",
  };

  // The dev build is a server of its own, so both can be connected.
  const NAME = import.meta.env.DEV ? "milestonespace-dev" : "milestonespace";

  let changes = $derived(aiChanges());

  let path = $state("");
  onMount(async () => {
    path = await invoke<string>("ai_helper_path");
  });

  let command = $derived(`claude mcp add --scope user ${NAME} "${path}" mcp`);
  let config = $derived(JSON.stringify({ mcpServers: { [NAME]: { command: path, args: ["mcp"] } } }, null, 2));

  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  }
</script>

<SettingsCard title="AI access" icon="bot">
  <SettingRow
    label="Let AI apps use MilestoneSpace"
    description={DESCRIPTIONS[settings.ai_access]}
    keywords="mcp claude assistant chatgpt read write privacy"
  >
    <select class="input input-sm w-40" bind:value={settings.ai_access} aria-label="Let AI apps use MilestoneSpace">
      <option value="off">Off</option>
      <option value="read">Read only</option>
      <option value="write">Read and write</option>
    </select>
    {#snippet below()}
      <p class="text-xs text-muted">
        MilestoneSpace itself sends nothing. But what an AI app reads here (project names and descriptions, milestones,
        tasks, Inbox ideas) goes to the company behind that AI. People, notes, links and folders are never shared, and nothing can be
        deleted.
      </p>
    {/snippet}
  </SettingRow>
</SettingsCard>

{#if settings.ai_access === "write" || changes.length > 0}
  <SettingsCard title="Recent AI changes" icon="rotate-ccw" description="The last 50, until you quit MilestoneSpace.">
    {#each changes as change (change.id)}
      <SettingRow label={change.message} description={formatDateTime(change.at)} keywords="undo history activity log">
        {#if change.undone}
          <span class="text-xs text-muted">Undone</span>
        {:else}
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => undoAiChange(change.id)}>
            Undo<span class="sr-only">: {change.message}</span>
          </button>
        {/if}
      </SettingRow>
    {:else}
      <SettingBlock label="Recent AI changes" keywords="undo history activity log">
        <EmptyState compact icon="bot" message="No AI changes yet" hint="What an AI app adds or edits shows up here, with Undo." />
      </SettingBlock>
    {/each}
  </SettingsCard>
{/if}

<SettingsCard title="Connect an AI app" icon="link" description="Once per app. MilestoneSpace has to be running, the tray is enough.">
  <SettingRow label="Claude Code" description="Run this command in a terminal." keywords="mcp setup connect command">
    <button type="button" class="btn btn-secondary btn-sm" disabled={!path} onclick={() => copy(command, "Command")}>
      <Icon name="copy" size={14} />Copy command
    </button>
  </SettingRow>
  <SettingRow
    label="Claude Desktop and other apps"
    description="Add this to the app's MCP settings file, then restart it."
    keywords="mcp setup connect config json cursor"
  >
    <button type="button" class="btn btn-secondary btn-sm" disabled={!path} onclick={() => copy(config, "Configuration")}>
      <Icon name="copy" size={14} />Copy configuration
    </button>
  </SettingRow>
  <SettingRow
    label="Ready-made prompts"
    description="Plan my day, Weekly review and Sort my Inbox. In Claude Code, type / and look for {NAME}."
    keywords="mcp prompt command slash plan review inbox"
  />
</SettingsCard>
