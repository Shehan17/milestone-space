<!-- Settings → About: version and updates, feedback, the website and the source code. -->
<script lang="ts">
  import { openUrl } from "@tauri-apps/plugin-opener";
  import Icon from "$lib/components/Icon.svelte";
  import { formatDateTime } from "$lib/dates";
  import { openFeedback } from "$lib/feedback.svelte";
  import { settings } from "$lib/settings.svelte";
  import { openTutorial } from "$lib/tutorial.svelte";
  import { checkForUpdates, openReleasePage, update } from "$lib/updates.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  let { version }: { version: string } = $props();

  const isDev = import.meta.env.DEV;
  const GITHUB_URL = "https://github.com/Shehan17/milestone-space";
  const WEBSITE_URL = "https://shehan17.github.io/milestone-space/";

  function updateText(): string {
    const checked = update.checkedAt ? ` Checked ${formatDateTime(update.checkedAt)}.` : "";
    switch (update.status) {
      case "available":
        return `Version ${update.latest} is available. The installer updates this copy and keeps your data.`;
      case "current":
        return `You have the latest version.${checked}`;
      case "error":
        return `Couldn't reach GitHub. Check your connection.`;
      default:
        return "";
    }
  }
</script>

<SettingsCard>
  <SettingRow label="MilestoneSpace" description={updateText() || undefined} keywords="version update download release">
    {#snippet leading()}
      <img src="/logo.png" alt="" class="size-12 shrink-0 rounded-item" />
    {/snippet}
    <span class="badge bg-hover text-muted tabular-nums">{version ? `Version ${version}` : "Version"}{isDev ? " · dev" : ""}</span>
    {#if update.status === "available"}
      <button type="button" class="btn btn-primary btn-sm" onclick={openReleasePage}>
        <Icon name="download" size={14} />Download {update.latest}
      </button>
    {:else}
      <button type="button" class="btn btn-secondary btn-sm" disabled={update.status === "checking"} onclick={checkForUpdates}>
        {update.status === "checking" ? "Checking…" : "Check for updates"}
      </button>
    {/if}
  </SettingRow>
  <SettingRow
    label="Check for updates automatically"
    description={isDev ? "Only in the installed app." : "Once a day, from GitHub. Nothing else is sent."}
    keywords="update automatic daily"
    toggle
  >
    <input type="checkbox" class="switch" bind:checked={settings.check_for_updates} />
  </SettingRow>
</SettingsCard>

<SettingsCard title="Help and links" icon="globe">
  <SettingRow label="Tutorial" description="A one-minute tour of the app." keywords="help guide tour getting started learn how to">
    <button type="button" class="btn btn-secondary btn-sm" onclick={() => openTutorial()}>Show tutorial</button>
  </SettingRow>
  <SettingRow label="Send feedback" keywords="bug report problem idea contact">
    <button type="button" class="btn btn-secondary btn-sm" onclick={() => openFeedback()}>
      <Icon name="mail" size={14} />Send feedback
    </button>
  </SettingRow>
  <SettingRow label="Website" keywords="homepage">
    <button type="button" class="btn btn-secondary btn-sm" onclick={() => openUrl(WEBSITE_URL)}>
      <Icon name="globe" size={14} />Open website
    </button>
  </SettingRow>
  <SettingRow label="Source code" keywords="github open source">
    <button type="button" class="btn btn-secondary btn-sm" onclick={() => openUrl(GITHUB_URL)}>
      <Icon name="github" size={14} />Open on GitHub
    </button>
  </SettingRow>
</SettingsCard>
