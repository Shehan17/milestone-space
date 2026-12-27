<!-- Settings → AI access: what AI apps may do through the MCP helper (src-tauri/src/mcp.rs), and how to connect one. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "$lib/components/Icon.svelte";
  import { settings, type AiAccess } from "$lib/settings.svelte";
  import { toast } from "$lib/toast.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  const DESCRIPTIONS: Record<AiAccess, string> = {
    off: "AI apps can't see or change anything.",
    read: "They can list your projects and tasks.",
    write: "They can also create projects, add and edit milestones and tasks, mark tasks as done, and add Inbox ideas.",
  };

  // The dev build is a server of its own, so both can be connected.
  const NAME = import.meta.env.DEV ? "milestonespace-dev" : "milestonespace";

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
        tasks) goes to the company behind that AI. People, notes, links and folders are never shared, and nothing can be
        deleted.
      </p>
    {/snippet}
  </SettingRow>
</SettingsCard>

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
</SettingsCard>
