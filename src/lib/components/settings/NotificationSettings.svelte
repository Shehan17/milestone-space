<!-- Settings → Notifications: the main switch with what's on, then reminders, the daily summary and quiet hours. -->
<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { formatTime } from "$lib/dates";
  import { inQuietHours, sendTestNotification } from "$lib/notifications";
  import { settings } from "$lib/settings.svelte";
  import { toast } from "$lib/toast.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";
  import TimeSelect from "./TimeSelect.svelte";

  const REMINDER_OPTIONS = [
    { days: 0, label: "On the day" },
    { days: 1, label: "1 day before" },
    { days: 3, label: "3 days before" },
  ];

  function toggleReminder(days: number) {
    settings.reminder_days = settings.reminder_days.includes(days)
      ? settings.reminder_days.filter((d) => d !== days)
      : [...settings.reminder_days, days].sort((a, b) => a - b);
  }

  const joinList = (items: string[]) =>
    items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

  // What's on, in one line: "Daily summary at 9:00 AM · reminders on the day and 1 day before · quiet 10:00 PM–7:00 AM".
  let summary = $derived.by(() => {
    if (!settings.notifications) return "Off: no deadline reminders and no daily summary.";
    const days = settings.reminder_days.map((d) => (d === 0 ? "on the day" : d === 1 ? "1 day before" : `${d} days before`));
    const parts = [
      settings.daily_summary ? `Daily summary at ${formatTime(settings.notify_time)}` : "No daily summary",
      days.length ? `reminders ${joinList(days)}` : "no deadline reminders",
    ];
    if (settings.quiet_hours) parts.push(`quiet ${formatTime(settings.quiet_start)}–${formatTime(settings.quiet_end)}`);
    return parts.join(" · ");
  });

  async function testNotification() {
    try {
      await sendTestNotification();
      toast.success("Test notification sent", { detail: "It should appear in the corner of your screen." });
    } catch (e) {
      toast.error("The test notification didn't show", e);
    }
  }
</script>

<SettingsCard>
  <SettingRow label="Notifications" description={summary} keywords="reminders alerts on off" toggle>
    {#snippet leading()}
      <span
        class="grid size-10 shrink-0 place-items-center rounded-item transition-colors duration-150 {settings.notifications
          ? 'bg-accent/12 text-accent-text'
          : 'bg-hover text-faint'}"
      >
        <Icon name="bell" size={19} />
      </span>
    {/snippet}
    <input type="checkbox" class="switch" bind:checked={settings.notifications} />
  </SettingRow>
</SettingsCard>

<SettingsCard title="Reminders and summary" icon="calendar">
  {#snippet actions()}
    <button type="button" class="btn btn-secondary btn-sm" onclick={testNotification}>Send a test</button>
  {/snippet}
  <SettingRow
    label="Deadline reminders"
    keywords="due before days"
    disabled={!settings.notifications}
  >
    {#each REMINDER_OPTIONS as option (option.days)}
      <label class="flex cursor-pointer items-center gap-1.5 text-xs text-fg">
        <input
          type="checkbox"
          class="checkbox"
          checked={settings.reminder_days.includes(option.days)}
          disabled={!settings.notifications}
          onchange={() => toggleReminder(option.days)}
        />
        {option.label}
      </label>
    {/each}
  </SettingRow>
  <SettingRow
    label="Daily summary"
    description="What's due, overdue and planned for today."
    keywords="morning digest"
    toggle
    disabled={!settings.notifications}
  >
    <input type="checkbox" class="switch" bind:checked={settings.daily_summary} disabled={!settings.notifications} />
  </SettingRow>
  <SettingRow
    label="Notification time"
    description="If the app isn't running then, they come when it starts."
    keywords="hour when"
    disabled={!settings.notifications}
  >
    <TimeSelect bind:value={settings.notify_time} label="Notification time" disabled={!settings.notifications} />
  </SettingRow>
  <SettingRow
    label="Quiet hours"
    description={settings.quiet_hours && inQuietHours() ? "It's quiet hours now." : undefined}
    keywords="do not disturb night silent"
    disabled={!settings.notifications}
  >
    <input type="checkbox" class="switch" bind:checked={settings.quiet_hours} disabled={!settings.notifications} aria-label="Quiet hours" />
    <TimeSelect bind:value={settings.quiet_start} label="Quiet from" disabled={!settings.notifications || !settings.quiet_hours} />
    <span class="text-xs text-faint">to</span>
    <TimeSelect bind:value={settings.quiet_end} label="Quiet until" disabled={!settings.notifications || !settings.quiet_hours} />
  </SettingRow>
</SettingsCard>
