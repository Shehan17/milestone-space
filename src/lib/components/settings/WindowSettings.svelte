<!-- Settings → Window and widget: what the sidebar and title bar show, and the Today widget on the desktop. -->
<script lang="ts">
  import { setWidgetOnTop, setWidgetShown, settings } from "$lib/settings.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";
</script>

<SettingsCard title="Sidebar" icon="panel">
  <SettingRow label="New button" keywords="sidebar add create" toggle>
    <input type="checkbox" class="switch" bind:checked={settings.sidebar_new_button} />
  </SettingRow>
  <SettingRow label="Quick capture tip" keywords="sidebar card hint" toggle>
    <input type="checkbox" class="switch" bind:checked={settings.sidebar_capture_tip} />
  </SettingRow>
</SettingsCard>

<SettingsCard title="Title bar" icon="monitor">
  <SettingRow label="Date and time" keywords="clock title bar" toggle>
    <input type="checkbox" class="switch" bind:checked={settings.title_bar_clock} />
  </SettingRow>
</SettingsCard>

<SettingsCard title="Today widget" icon="sun">
  <SettingRow
    label="Show the widget"
    description="Today's plan in a small window on your desktop."
    keywords="desktop today"
    toggle
  >
    <input type="checkbox" class="switch" checked={settings.show_widget} onchange={(e) => setWidgetShown(e.currentTarget.checked)} />
  </SettingRow>
  <SettingRow
    label="Keep the widget on top"
    keywords="always on top desktop"
    toggle
    disabled={!settings.show_widget}
  >
    <input
      type="checkbox"
      class="switch"
      checked={settings.widget_on_top}
      disabled={!settings.show_widget}
      onchange={(e) => setWidgetOnTop(e.currentTarget.checked)}
    />
  </SettingRow>
</SettingsCard>
