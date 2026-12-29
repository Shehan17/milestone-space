<!-- A drawing of the app's AI access table, with its starting switches, and the list of recent changes. -->
<script lang="ts">
  import { aiPermissions } from "$lib/content";

  const changes = ["AI marked “Send the invoice” as done", "AI added the task “Book the exam slot”"];
  const columns = "grid w-32 shrink-0 grid-cols-3 items-center justify-items-center sm:w-44";
</script>

{#snippet toggle(on: boolean)}
  <span class={["flex h-5 w-9 items-center rounded-full p-0.5", on ? "justify-end bg-accent" : "bg-line-strong"]}>
    <span class="size-4 rounded-full bg-on-accent"></span>
  </span>
{/snippet}

<div
  role="img"
  aria-label="The AI access settings: a table with See, Change and Delete switches for projects, tasks, Inbox ideas, notes and links. Notes, links and every Delete switch are off. Below it, two recent AI changes, each with an Undo button."
>
  <div class="card divide-y divide-line" aria-hidden="true">
    <div class="flex items-center justify-between gap-3 px-3 sm:px-4 py-3">
      <span class="font-semibold text-strong">Permissions</span>
      <span class="{columns} text-xs text-muted"><span>See</span><span>Change</span><span>Delete</span></span>
    </div>
    {#each aiPermissions as row (row.label)}
      <div class="flex items-center justify-between gap-3 px-3 sm:px-4 py-3">
        <span class="text-sm text-fg">{row.label}</span>
        <span class={columns}>
          {#if row.see === "always"}<span class="text-xs text-muted">Always</span>{:else}{@render toggle(row.see)}{/if}
          {@render toggle(row.change)}
          {@render toggle(row.remove)}
        </span>
      </div>
    {/each}
  </div>
  <div class="card mt-3 divide-y divide-line" aria-hidden="true">
    {#each changes as change (change)}
      <div class="flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5">
        <span class="text-sm text-fg">{change}</span>
        <span class="rounded-control border border-line-strong px-2.5 py-1 text-xs font-medium text-strong">Undo</span>
      </div>
    {/each}
  </div>
</div>
