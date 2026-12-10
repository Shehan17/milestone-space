<!--
  Placeholder rows while a list loads, shaped like the rows that will replace them. They fade in after
  150 ms, so a fast load shows nothing.
    task     a task row: title and meta, due date, the round done toggle (on the side Settings puts it)
    person   a Network row: avatar, name and contact
    compact  the Today widget's tight rows
-->
<script lang="ts">
  import { settings } from "$lib/settings.svelte";

  let { rows = 3, variant = "task" }: { rows?: number; variant?: "task" | "person" | "compact" } = $props();

  const WIDTHS = [55, 38, 47, 32];
  let items = $derived(Array.from({ length: rows }, (_, i) => WIDTHS[i % WIDTHS.length]));
  let checkLeft = $derived(settings.done_toggle_side === "left");
</script>

<div class="divide-y divide-line" aria-busy="true" aria-label="Loading">
  {#each items as width, i (i)}
    {#if variant === "person"}
      <div class="flex min-h-15 items-center gap-3.5 px-5 py-2.5">
        <span class="skeleton size-9.5 shrink-0 rounded-item"></span>
        <span class="flex-1 space-y-2">
          <span class="skeleton block h-2.5" style="width: {width}%"></span>
          <span class="skeleton block h-2 w-1/4"></span>
        </span>
      </div>
    {:else if variant === "compact"}
      <div class="flex items-center gap-2.5 px-3.5 py-2.5">
        <span class="skeleton size-4.5 shrink-0"></span>
        <span class="skeleton h-2.5" style="width: {width + 10}%"></span>
      </div>
    {:else}
      <div class="flex min-h-13 items-center gap-3.5 px-5 py-2">
        {#if checkLeft}<span class="skeleton size-5.5 shrink-0"></span>{/if}
        <span class="flex-1 space-y-2">
          <span class="skeleton block h-2.5" style="width: {width}%"></span>
          <span class="skeleton block h-2 w-1/5"></span>
        </span>
        <span class="skeleton h-2.5 w-14 shrink-0"></span>
        {#if !checkLeft}<span class="skeleton ml-2 size-5.5 shrink-0"></span>{/if}
      </div>
    {/if}
  {/each}
</div>
