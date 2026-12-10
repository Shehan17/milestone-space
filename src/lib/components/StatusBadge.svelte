<script lang="ts">
  import { STATUS_LABELS, type ProjectStatus } from "$lib/types";
  import Icon, { type IconName } from "./Icon.svelte";

  let { status }: { status: ProjectStatus } = $props();

  // Active is the normal case: a quiet badge with an accent dot, so a grid of active projects isn't filled with
  // the accent. On hold and Completed stand out with an icon: a pause on an outlined badge, a green check.
  // No warm colors: those mean "late".
  const styles: Record<ProjectStatus, { badge: string; icon?: IconName }> = {
    active: { badge: "bg-selected text-fg" },
    on_hold: { badge: "bg-selected text-strong ring-1 ring-line-strong ring-inset", icon: "pause" },
    completed: { badge: "bg-success/12 text-success", icon: "check-circle" },
  };
</script>

<span class="badge gap-1.5 rounded-full px-2.5 {styles[status].badge}">
  {#if styles[status].icon}
    <Icon name={styles[status].icon!} size={12} />
  {:else}
    <span class="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true"></span>
  {/if}{STATUS_LABELS[status]}
</span>
