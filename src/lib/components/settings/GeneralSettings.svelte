<!-- Settings → General: name and start page, starting and closing, and resetting every setting. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { START_PAGES, resetSettings, settings } from "$lib/settings.svelte";
  import { getTheme, type ThemeId } from "$lib/theme";
  import { toast } from "$lib/toast.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  /** The page's current theme: a reset changes it, and Appearance shows it. */
  let { theme = $bindable() }: { theme: ThemeId } = $props();

  const isDev = import.meta.env.DEV;

  // Start with Windows. Only the installed app can register itself: in dev it would register
  // the debug build. The installed app turns it on the first time it runs (src-tauri/src/lib.rs).
  let autostart = $state(false);

  onMount(async () => {
    if (!isDev) autostart = await isEnabled();
  });

  async function toggleAutostart() {
    try {
      if (autostart) await disable();
      else await enable();
    } catch (e) {
      toast.error("Couldn't change Start with Windows", e);
    }
    autostart = await isEnabled();
  }

  // Reset all settings (not the data): asks first, then offers Undo.
  let resetOpen = $state(false);

  async function confirmReset() {
    resetOpen = false;
    const undo = await resetSettings();
    theme = getTheme();
    toast.undo("Settings reset to their defaults", async () => {
      await undo();
      theme = getTheme();
    });
  }
</script>

<SettingsCard title="Profile" icon="user">
  <SettingRow label="Your name" description="For the greeting on Today." keywords="display name greeting">
    <input
      class="input input-sm w-44"
      value={settings.display_name}
      onchange={(e) => (settings.display_name = e.currentTarget.value.trim())}
      placeholder="Optional"
      aria-label="Your name"
      autocomplete="off"
    />
  </SettingRow>
  <SettingRow label="Start page" keywords="home open first launch">
    <select class="input input-sm w-36" bind:value={settings.start_page} aria-label="Start page">
      {#each START_PAGES as startPage (startPage.value)}
        <option value={startPage.value}>{startPage.label}</option>
      {/each}
    </select>
  </SettingRow>
</SettingsCard>

<SettingsCard title="Startup and closing" icon="monitor">
  <SettingRow
    label="Start with Windows"
    description={isDev ? "Only in the installed app." : undefined}
    keywords="autostart login boot startup"
    toggle
    disabled={isDev}
  >
    <input type="checkbox" class="switch" checked={autostart} disabled={isDev} onchange={toggleAutostart} />
  </SettingRow>
  <SettingRow
    label="Start minimized to tray"
    description="When it starts with Windows."
    keywords="hidden background startup"
    toggle
  >
    <input type="checkbox" class="switch" bind:checked={settings.start_minimized} />
  </SettingRow>
  <SettingRow
    label="Close button minimizes to tray"
    description={settings.close_to_tray
      ? "Quit from the tray icon's menu."
      : "Closing quits the app: no quick capture, reminders or backups until you open it again."}
    keywords="quit exit background"
    toggle
  >
    <input type="checkbox" class="switch" bind:checked={settings.close_to_tray} />
  </SettingRow>
</SettingsCard>

<SettingsCard>
  <SettingRow
    label="Reset all settings"
    description="Your projects, tasks and other data aren't touched."
    keywords="defaults restore factory"
  >
    <button type="button" class="btn btn-danger-ghost btn-sm" onclick={() => (resetOpen = true)}>
      <Icon name="rotate-ccw" size={14} />Reset settings…
    </button>
  </SettingRow>
</SettingsCard>

<Modal open={resetOpen} title="Reset all settings?" submitLabel="Reset settings" danger onclose={() => (resetOpen = false)} onsubmit={confirmReset}>
  <p class="text-sm text-fg">
    Every setting goes back to its default: the theme and appearance, your name and start page, date and time formats,
    notifications, the quick capture keys, the Today widget, the sidebar, defaults for new projects and tasks,
    backups (schedule, folder, how many to keep) and AI access (off, with its usual switches).
  </p>
  <p class="text-xs text-faint">
    Your projects, tasks, notes, Network and existing backups stay as they are, and so does Start with Windows. You can
    undo this right after.
  </p>
</Modal>
