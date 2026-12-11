<!--
  A task in a Stash section (project page, General tasks). Laid out like a task row: title, then milestone · people
  on one line; Restore and Delete float in over the end on hover or focus.
-->
<script lang="ts">
  import type { Task } from "$lib/types";
  import DeadlineLabel from "./DeadlineLabel.svelte";
  import Icon from "./Icon.svelte";
  import PriorityBadge from "./PriorityBadge.svelte";

  type TaskAction = (task: Task) => void | Promise<void>;

  interface Props {
    task: Task;
    onedit: TaskAction;
    onrestore: TaskAction;
    ondelete: TaskAction;
  }

  let { task, onedit, onrestore, ondelete }: Props = $props();
</script>

<div class="group relative list-row">
  <button type="button" class="min-w-0 flex-1 cursor-pointer text-left" title="Edit {task.title}" onclick={() => onedit(task)}>
    <span class="block truncate text-sm {task.is_done ? 'text-faint line-through' : 'text-fg'}">{task.title}</span>
    {#if task.milestone_title || task.mentions.length > 0}
      <span class="flex min-w-0 items-center gap-1.5 text-xs text-faint">
        {#if task.milestone_title}
          <span class="inline-flex min-w-0 items-center gap-1"><Icon name="flag" size={12} /><span class="truncate">{task.milestone_title}</span></span>
        {/if}
        {#if task.milestone_title && task.mentions.length > 0}<span aria-hidden="true">·</span>{/if}
        {#if task.mentions.length > 0}
          <span class="inline-flex min-w-0 items-center gap-1" title="People: {task.mentions.map((m) => m.name).join(', ')}">
            <Icon name="user" size={12} /><span class="truncate">{task.mentions.map((m) => m.name).join(", ")}</span>
          </span>
        {/if}
      </span>
    {/if}
  </button>
  {#if !task.is_done}<PriorityBadge priority={task.priority} />{/if}
  <div class="min-w-22 shrink-0 text-right"><DeadlineLabel date={task.due_date} done={task.is_done} /></div>
  <div class="row-actions row-actions-end">
    <button type="button" class="btn btn-soft btn-sm" title="Back to the task list" onclick={() => onrestore(task)}>
      <Icon name="archive-restore" size={14} />Restore
    </button>
    <button type="button" class="icon-btn icon-btn-danger size-8" aria-label="Delete {task.title}" title="Delete" onclick={() => ondelete(task)}>
      <Icon name="trash" size={15} />
    </button>
  </div>
</div>
