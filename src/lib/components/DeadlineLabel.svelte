<!--
  A due date as it reads in lists: overdue in red, within 3 days in orange, otherwise gray.
  Close dates read relative ("tomorrow"), later ones as the date; the tooltip has the full date.
-->
<script lang="ts">
  import { daysUntil, deadlineText, deadlineTone, formatWeekdayDate, relativeDays } from "$lib/dates";

  interface Props {
    date: string | null;
    /** Finished items are shown in gray as a plain date, never as overdue. */
    done?: boolean;
    /** Text for no date. By default nothing is shown, which keeps lists quiet. */
    empty?: string;
    /** 12px text for tight spots like the Today widget (the smallest size on the type scale). */
    small?: boolean;
    /** Take the size of the line it sits in (the project page's header). */
    inherit?: boolean;
    /** Always relative ("in 23 days"), for a spot that already shows the date. */
    relative?: boolean;
  }

  let { date, done = false, empty = "", small = false, inherit = false, relative = false }: Props = $props();

  let size = $derived(inherit ? "" : small ? "text-2xs" : "text-xs");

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
    {relative ? relativeDays(daysUntil(date)) : deadlineText(date)}
  </span>
{/if}
