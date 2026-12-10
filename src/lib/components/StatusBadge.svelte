<script lang="ts">
  import { STATUS_LABELS, type ProjectStatus } from "$lib/types";

  let { status }: { status: ProjectStatus } = $props();

  // Active is the normal case: a quiet badge with an accent dot, so a grid of active projects isn't filled with
  // the accent. On hold and Completed stand out as solid badges: the strongest text color, and green. Their text is
  // the page color (canvas), which passes AA on both in every theme. No warm colors: those mean "late".
  const styles: Record<ProjectStatus, string> = {
    active: "bg-selected text-fg",
    on_hold: "bg-strong text-canvas",
    completed: "bg-success text-canvas",
  };
</script>

<span class="badge gap-1.5 rounded-full px-2.5 {styles[status]}">
  {#if status === "active"}<span class="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true"></span>{/if}{STATUS_LABELS[status]}
</span>
