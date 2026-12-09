<!--
  A due date as it reads in lists: overdue in red, within 3 days in orange, otherwise gray.
  Close dates read relative ("tomorrow"), later ones as the date; the tooltip has the full date.
-->
<script lang="ts">
  import { daysUntil, deadlineText, deadlineTone, formatWeekdayDate } from "$lib/dates";

  interface Props {
    date: string | null;
    /** Finished items are shown in gray as a plain date, never as overdue. */
    done?: boolean;
    /** Text for no date. By default nothing is shown, which keeps lists quiet. */
    empty?: string;
    /** 11px text for tight spots like the Today widget (below the type scale on purpose). */
    small?: boolean;
  }

  let { date, done = false, empty = "", small = false }: Props = $props();

  let size = $derived(small ? "text-[0.6875rem] leading-4" : "text-xs");

  const toneClass = {
    overdue: "font-medium text-danger",
    soon: "text-warning",
    normal: "text-muted",
  };
</script>

{#if !date}
  {#if empty}<span class="{size} text-faint">{empty}</span>{/if}
{:else if done}
  <span class="{size} whitespace-nowrap text-faint" title={formatWeekdayDate(date)}>{formatWeekdayDate(date)}</span>
{:else}
  <span class="{size} whitespace-nowrap {toneClass[deadlineTone(daysUntil(date))]}" title="Due {formatWeekdayDate(date)}">
    {deadlineText(date)}
  </span>
{/if}
