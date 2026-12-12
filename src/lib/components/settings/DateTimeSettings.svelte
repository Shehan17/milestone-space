<!-- Settings → Date and time: how dates and times are shown, and when the week starts. -->
<script lang="ts">
  import Tabs from "$lib/components/Tabs.svelte";
  import { formatDate } from "$lib/dates";
  import { settings, type DateFormat, type TimeFormat, type WeekStart } from "$lib/settings.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  // Examples use a date next year, so the worded formats show the year too.
  const DATE_FORMATS: DateFormat[] = ["d MMM yyyy", "MMM d, yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"];
  const EXAMPLE_DATE = `${new Date().getFullYear() + 1}-12-25`;
  const timeOptions: { value: TimeFormat; label: string }[] = [
    { value: "12h", label: "12-hour (9:00 PM)" },
    { value: "24h", label: "24-hour (21:00)" },
  ];
  const weekOptions: { value: WeekStart; label: string }[] = [
    { value: "monday", label: "Monday" },
    { value: "sunday", label: "Sunday" },
  ];
</script>

<SettingsCard title="Formats" icon="calendar">
  <SettingRow label="Date format" keywords="day month year">
    <select class="input input-sm w-44" bind:value={settings.date_format} aria-label="Date format">
      {#each DATE_FORMATS as format (format)}
        <option value={format}>{formatDate(EXAMPLE_DATE, format)}</option>
      {/each}
    </select>
  </SettingRow>
  <SettingRow label="Time format" keywords="clock 12 24 hour am pm">
    <Tabs options={timeOptions} bind:value={settings.time_format} label="Time format" />
  </SettingRow>
  <SettingRow label="Week starts on" keywords="monday sunday calendar">
    <Tabs options={weekOptions} bind:value={settings.week_start} label="Week starts on" />
  </SettingRow>
</SettingsCard>
