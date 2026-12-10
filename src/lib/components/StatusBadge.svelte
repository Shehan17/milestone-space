<script lang="ts">
  import { STATUS_LABELS, type ProjectStatus } from "$lib/types";

  let { status }: { status: ProjectStatus } = $props();

  // A quiet badge with a status dot: active gets the accent dot, on hold and completed step back.
  // The accent stays a dot, so a grid of active projects isn't filled with it. No warm colors: those mean "late".
  const styles: Record<ProjectStatus, { text: string; dot: string }> = {
    active: { text: "text-fg", dot: "bg-accent" },
    on_hold: { text: "text-muted", dot: "border-[1.5px] border-faint" },
    completed: { text: "text-muted", dot: "bg-success" },
  };
</script>

<span class="badge gap-1.5 rounded-full bg-selected px-2.5 {styles[status].text}">
  <span class="size-1.5 shrink-0 rounded-full {styles[status].dot}" aria-hidden="true"></span>{STATUS_LABELS[status]}
</span>
